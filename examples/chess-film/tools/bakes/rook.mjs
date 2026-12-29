// Rook: a watchtower that is also its own guard. Dunstan (Hearth) is a round limestone beacon tower with a corbel
// moustache; Skerrow (Tide) is an eight-sided slate harbour tower with a carved wave beard. The face is cut from the
// same coursed blocks as the wall: brows are a split lintel, the lip is a course joint, the jaw is a loose sill stone.
import { shape, sphere, ellipsoid, roundCone, box, torus, cylinder, lathe, sweep, extrude, smoothUnion, union, spline, smoothstep, clamp, lerp, smin, smax, noise3, fbm3, hash3, rng, bake } from '../sculpt/index.mjs';

const { sin, cos, PI, abs, hypot, atan2, max, min, sqrt, round, floor } = Math;
const PLAT = 0.142, R0 = 0.24, EYE = [0.083, 0.764, 0.196], EYE_R = 0.041;
const S = [0.292, 0.665, 0], E = [0.33, 0.44, -0.035], W = [0.322, 0.292, 0.05], FIST = [0.318, 0.222, 0.075];

// ------------------------------------------------------------------ plan and masonry
const OCT = [0, 1, 2, 3].map((i) => [sin(i * PI / 4), cos(i * PI / 4)]);
const planOf = (round_) => (round_ ? (x, z) => hypot(x, z) : (x, z) => { let q = 0; for (const [a, b] of OCT) q = smax(q, abs(x * a + z * b), 0.018); return q; });
/** Upright form with a round or eight-sided plan. */
const drum = (plan, profile, r = 0.003) => { const L = lathe(profile, r), R = L.b[3] * 1.085; return shape((x, y, z) => L.f(plan(x, z), y, 0), [-R, L.b[1], -R, R, L.b[4], R]); };

/** Coursed blocks. Returns distance to the nearest joint and a tone per block. patches are hand-placed face stones. */
function masonry(courses, patches, seed) {
  const inside = (p, u, y) => min(u - p[0], p[1] - u, y - p[2], p[3] - y);
  return (x, y, z) => {
    const u = atan2(x, z) * R0; let near = 9;
    for (let i = 0; i < patches.length; i++) { const d = inside(patches[i], u, y); if (d >= 0) return [d, hash3(i, 7, 3, seed), 100 + i]; near = min(near, -d); }
    for (let c = 0; c < courses.length; c++) {
      const [a, b, n, ph] = courses[c]; if (y < a || y >= b) { if ((c === 0 && y < a) || (c === courses.length - 1 && y >= b)) return [min(near, 0.04), 0.5, 0]; continue; }
      let t = (atan2(x, z) / (2 * PI) + 1) * n + ph; const k = floor(t); // joints wander a little so no two blocks are the same width
      const j0 = (hash3(k % n, c, 1, seed) - 0.5) * 0.3, j1 = (hash3((k + 1) % n, c, 1, seed) - 0.5) * 0.3, w = 2 * PI * R0 / n; let f = t - k, id = k % n, e;
      if (f < j0) { e = (j0 - f) * w; id = (k - 1 + n) % n; } else if (f > 1 + j1) { e = (f - 1 - j1) * w; id = (k + 1) % n; } else e = min(f - j0, 1 + j1 - f) * w;
      return [min(e, y - a, b - y, near), hash3(id, c, 2, seed), c * 20 + id];
    }
    return [0.04, 0.5, 0];
  };
}
/** Joint, softened arris, chipped edges, block set in or out, hand-dressed face. */
const dress = (m, { depth = 0.0105, wide = 0.0085, out = 0.007, mask = () => 1, seed = 1, wear = 1 } = {}) => (x, y, z) => {
  const [e0, , id] = m(x, y, z), k = mask(x, y, z), chip = max(0, noise3(x * 31, y * 31, z * 31, seed) - 0.25) * 0.011 * wear, e = max(0, e0 - chip), t = clamp(e / wide), arris = 1 - sqrt(max(0, 1 - (1 - t) * (1 - t)));
  return k * (-depth * arris + (hash3(id, 5, 5, seed) - 0.5) * out * smoothstep(0, wide, e)) + 0.0022 * wear * fbm3(x * 17, y * 17, z * 17, 2, seed + 3);
};
const DRESS = 0.018;
const tone = (m) => (x, y, z) => 0.37 * m(x, y, z)[1];
const flat = (v) => () => 0.37 * v;
const orient = (y, r, th, dy = 0) => (s) => s.at(0, y + dy, r).rot(0, th, 0);

// ------------------------------------------------------------------ small ironwork
const rivet = (r = 0.008) => ellipsoid(r, r, r * 0.6);
const strap = (pts, w, t) => sweep(pts, { r: w / 2, flat: t / w, up: [0, 0, 1] });

function heater(w, h, n = 7) { const R = []; for (let i = 0; i <= n; i++) { const t = i / n; R.push([w / 2 * cos(t * PI / 2) ** 0.62, -h * 0.12 - h * 0.5 * sin(t * PI / 2)]); } const top = [[w / 2, h * 0.36], [w * 0.25, h * 0.375], [0, h * 0.41]]; return [...top.slice().reverse().map(([x, y]) => [-x, y]).slice(1).reverse(), ...[]].length ? [[0, h * 0.41], [-w * 0.25, h * 0.375], [-w / 2, h * 0.36], ...R.map(([x, y]) => [-x, y]), ...R.slice(0, -1).reverse(), [w / 2, h * 0.36], [w * 0.25, h * 0.375]] : R; }
const bendZ = (s, k) => s.warp((x, y, z) => [x, y, z + k * x * x], 0.03);

function build(court) {
  const H = court === 'hearth', plan = planOf(H), sd = H ? 11 : 47, parts = [], add = (name, s, material, o = {}) => parts.push({ name, shape: s, material, ...o });
  const eyes = (s) => s.at(...EYE).mirrorX();

  // ---------------------------------------------------------------- turned plinth
  let plinth = lathe([[0, 0], [0.372, 0], [0.387, 0.01], [0.389, 0.024], [0.385, 0.036], [0.374, 0.041], [0.366, 0.043], [0.366, 0.07], [0.374, 0.072], ...spline([[0.379, 0.077], [0.38, 0.087], [0.371, 0.099], [0.358, 0.103]], 4), [0.355, 0.104], [0.355, 0.126], [0.36, 0.126], [0.362, 0.134], [0.357, PLAT], [0, PLAT]], 0.0015);
  // Hearth: billet moulding, like little merlons. Tide: cable moulding, like a mooring rope.
  plinth = H ? plinth.displace((x, y, z) => { const a = atan2(x, z) * 26 / (2 * PI), f = abs(a - floor(a) - 0.5); return -0.011 * smoothstep(0.25, 0.3, f) * smoothstep(0.336, 0.342, hypot(x, z)) * smoothstep(0.1035, 0.1055, y) * smoothstep(0.1265, 0.1245, y); }, 0.012)
    : plinth.displace((x, y, z) => { const k = smoothstep(0.072, 0.08, y) * smoothstep(0.103, 0.095, y) * smoothstep(0.34, 0.36, hypot(x, z)); return -0.0065 * k * (1 - abs(sin(atan2(x, z) * 24 + y * 62))) ** 1.6; }, 0.008);
  add('plinth', plinth.at(0, 0.0022, 0).displace((x, y, z) => 0.0012 * fbm3(x * 9, y * 14, z * 9, 2, 4), 0.002), 'body', { res: 0.0048, tris: [1850, 40, 40], ao: 0.1, edge: 0.012, lipschitz: 2 });
  const pl = []; for (let i = 0; i < 16; i++) pl.push(rivet(0.0072).at(0, 0.0565, 0.3725).rot(0, (i + 0.5) / 16 * 2 * PI, 0));

  // ---------------------------------------------------------------- foot of the tower: battered, with a door at the back
  // The dressed blocks themselves are laid at run time (src/pieces/rook.js), so they stay crisp at every detail level.
  // The cores baked here stand in for that masonry when the occlusion of the other parts is worked out.
  const arch = (w, h, pointy) => { const o = [[-w, 0], [w, 0]]; for (let i = 0; i <= 8; i++) { const a = i / 8 * PI; o.push([w * cos(a), h + w * sin(a) * (pointy ? 1 + 0.45 * (1 - abs(cos(a))) : 1)]); } return o; };
  const DZ = 0.262, door = (g, d) => extrude(arch(0.048 + g, 0.1, !H), d, 0.003).at(0, PLAT, 0);
  add('coreFoot', drum(plan, [[0, PLAT - 0.01], [0.279, PLAT - 0.01], [0.263, 0.206], [0.255, 0.274], [0.244, 0.349], [0, 0.349]], 0.002).cut(door(0.004, 0.12).at(0, -0.02, -DZ - 0.052), 0.002), 'stone', { res: 0.012, tris: [40, 40, 40], ao: 0.12, paint: flat(0.3) });
  const plank = extrude(arch(0.05, 0.1, !H), 0.016, 0.002).at(0, PLAT - 0.002, -DZ + 0.012).displace((x, y, z) => { const f = abs(x / 0.024 - round(x / 0.024)) * 0.024; return -0.003 * smoothstep(0.0035, 0, f); }, 0.004);
  add('door', plank, 'trim', { res: 0.0035, tris: [260, 40, 14], ao: 0.05 });
  const dz = -DZ + 0.002, iron = [];
  for (const y of [PLAT + 0.032, PLAT + 0.1]) { iron.push(box(0.074, 0.011, 0.005, 0.0015).at(0.006, y, dz)); iron.push(sphere(0.0085).scale(1, 1, 0.45).at(-0.033, y, dz)); for (const x of [-0.012, 0.012, 0.034]) iron.push(rivet(0.0042).at(x, y, dz - 0.003)); }

  // ---------------------------------------------------------------- upper tower and face
  const patches = [
    [-0.05, 0.05, 0.654, 0.88],                                                   // nose
    ...[1, -1].flatMap((k) => (H ? [[0.05, 0.152, 0.715, 0.88], [0.05, 0.152, 0.654, 0.715]] : [[0.05, 0.152, 0.654, 0.88]]).concat([[0.152, 0.2, 0.767, 0.9], [0.152, 0.2, 0.654, 0.767]]).map(([a, b, c, d]) => (k > 0 ? [a, b, c, d] : [-b, -a, c, d]))), // eye stones, cheeks, and jambs in line with the courses
    [0, 0.112, 0.588, 0.654], [-0.112, 0, 0.588, 0.654],                          // upper lip
    [0.112, 0.19, 0.546, 0.654], [-0.19, -0.112, 0.546, 0.654], [0.112, 0.19, 0.44, 0.546], [-0.19, -0.112, 0.44, 0.546], [-0.112, 0.112, 0.44, 0.588], // jambs, jaw bay
  ];
  const wallM = masonry([[0.3, 1.1, 1, 0]], patches, sd + 5);
  const sector = shape((x, y, z) => max(abs(atan2(x, z)) * R0 - 0.1915, 0.4385 - y, y - 0.8815, 0.1 - z) * 0.9, [-0.24, 0.44, 0.09, 0.24, 0.88, 0.4]);
  let wall = drum(plan, [[0, 0.43], [0.238, 0.43], [0.236, 0.6], [0.236, 0.89], [0, 0.89]], 0.004).keep(shape((x, y, z) => 0.05 - z, [-0.3, 0.4, 0.05, 0.3, 0.9, 0.4]));
  // half of the face, mirrored
  const face = H ? smoothUnion(0.03,
    ellipsoid(0.056, 0.042, 0.05).rot(0, 0.5, 0.25).at(0.122, 0.682, 0.196),      // heavy cheeks
    ellipsoid(0.045, 0.06, 0.05).rot(0, 0.6, 0.1).at(0.138, 0.592, 0.178),        // jowls
    box(0.1, 0.05, 0.05, 0.018).at(0.045, 0.632, 0.226))
    : smoothUnion(0.022,
      ellipsoid(0.066, 0.024, 0.036).rot(0, 0.55, 0.28).at(0.112, 0.708, 0.206), // high, sharp cheekbones
      ellipsoid(0.018, 0.08, 0.024).rot(0, 0.5, -0.05).at(0.122, 0.62, 0.2),
      box(0.078, 0.036, 0.04, 0.012).at(0.034, 0.618, 0.23));
  // nose: a dressed wedge with a flat bridge and two flat flanks, cut from the middle stone
  const along = (pts) => (y) => { let i = 0; while (i < pts.length - 2 && y > pts[i + 1][0]) i++; return lerp(pts[i][1], pts[i + 1][1], smoothstep(0, 1, (y - pts[i][0]) / (pts[i + 1][0] - pts[i][0])) * 0.5 + clamp((y - pts[i][0]) / (pts[i + 1][0] - pts[i][0])) * 0.5); };
  const front = along(H ? [[0.655, 0.312], [0.695, 0.324], [0.765, 0.29], [0.83, 0.26], [0.875, 0.25]] : [[0.65, 0.312], [0.69, 0.322], [0.745, 0.32], [0.79, 0.293], [0.835, 0.26], [0.875, 0.248]]), half = along(H ? [[0.655, 0.054], [0.695, 0.056], [0.755, 0.036], [0.82, 0.029], [0.875, 0.032]] : [[0.65, 0.042], [0.7, 0.047], [0.76, 0.037], [0.82, 0.027], [0.875, 0.03]]);
  const wedge = shape((x, y, z) => smax(smax(smax((z - front(y)) * 0.9, abs(x) * 0.93 + (z - 0.24) * 0.3 - half(y), H ? 0.026 : 0.018), (H ? 0.664 : 0.656) - y + (z - 0.27) * (H ? 0.1 : -0.15), 0.014), 0.2 - z, 0.005), [-0.09, 0.62, 0.2, 0.09, 0.875, 0.33]);
  const noseCut = wedge.add((H ? ellipsoid(0.024, 0.02, 0.032).at(0.047, 0.683, 0.258) : ellipsoid(0.016, 0.018, 0.03).at(0.037, 0.677, 0.258)).mirrorX(), 0.012);
  wall = wall.add(face.mirrorX(), H ? 0.04 : 0.026)
    .cut(eyes(ellipsoid(0.061, 0.047, 0.06).rot(0, 0.12, H ? -0.12 : 0.1).at(0.004, 0.002, 0.03)), 0.016)
    .add(noseCut, 0.012);
  if (!H) wall = wall.cut(ellipsoid(0.026, 0.05, 0.03).rot(0.0, 0.5, -0.12).at(0.098, 0.652, 0.243).mirrorX(), 0.03); // hollow cheeks
  if (H) wall = wall.cut(ellipsoid(0.011, 0.007, 0.014).at(H ? 0.023 : 0.03, H ? 0.655 : 0.656, H ? 0.292 : 0.27).mirrorX(), 0.008); // nostrils
  const eyeMask = (x, y, z) => smoothstep(0.046, 0.066, hypot(abs(x) - EYE[0], (y - EYE[1]) * 1.15, z < 0 ? 1 : 0)) * (1 - 0.92 * smoothstep(0.066, 0.052, abs(x)) * smoothstep(0.665, 0.69, y) * smoothstep(0.215, 0.235, z)) * (H ? 1 : 1 - 0.95 * smoothstep(0.655, 0.68, y) * smoothstep(0.83, 0.8, y) * smoothstep(0.2, 0.18, abs(x)));
  wall = wall.displace(dress(wallM, { seed: sd + 5, mask: eyeMask }), DRESS);
  // lower lids and the bag under them, cut from the eye stone
  const lower = (r, dy, t) => ellipsoid(EYE_R + r, EYE_R + r, EYE_R + r).cut(box(0.3, 0.2, 0.3, 0.001).rot(-0.12, 0, t).at(0, 0.1 + dy, 0), 0.004);
  wall = wall.add(eyes(lower(0.0085, -0.021, H ? 0.1 : -0.1)), H ? 0.006 : 0.012);
  if (H) wall = wall.add(eyes(sweep([[-0.042, -0.034, 0.03], [0, -0.046, 0.034], [0.046, -0.032, 0.018]], { r: [0.005, 0.009, 0.005] })), 0.02);
  // the mouth is a bay behind the sill stone
  wall = wall.cut(box(0.218, 0.142, 0.17, 0.006).at(0, 0.518, 0.225), 0.003);
  if (H) wall = wall.cut(box(0.17, 0.02, 0.16, 0.006).at(0, 0.59, 0.2), 0.006);
  else wall = wall.cut(sweep([[0, 0.594, 0.27], [0.05, 0.592, 0.262], [0.1, 0.578, 0.235]], { r: 0.008 }).mirrorX(), 0.005);
  add('coreTorso', drum(plan, [[0, 0.335], [0.239, 0.335], [0.239, 0.4], [0.229, 0.44], [0.2275, 0.6], [0.2275, 0.96], [0, 0.96]], 0.002).cut(box(0.32, 0.43, 0.3, 0.002).at(0, 0.662, 0.21)), 'stone', { pivot: 'torso', res: 0.012, tris: [40, 40, 40], ao: 0.12, paint: flat(0.3) });
  add('sockets', smoothUnion(0.012, cylinder(0.073, 0.05, 0.006).rot(0, 0, PI / 2).at(0.224, S[1], 0), box(0.06, 0.07, 0.085, 0.012).rot(0, 0, 0.5).at(0.212, 0.603, 0)).mirrorX().displace((x, y, z) => 0.003 * fbm3(x * 20, y * 20, z * 20, 2, sd), 0.004), 'stone', { pivot: 'torso', res: 0.005, tris: [400, 110, 24], ao: 0.1, edge: 0.012, paint: flat(0.45) });
  add('face', wall.keep(sector, 0.004), 'stone', { pivot: 'torso', res: 0.004, tris: [5300, H ? 1190 : 1060, H ? 450 : 440], ao: 0.13, edge: 0.011, lipschitz: 2.2, paint: tone(wallM), focus: [{ at: [0, 0.71, 0.25], r: 0.17, w: 1.9 }] });

  // brows: a lintel that split in two long ago
  const brow = (s) => {
    const o = H ? [[-0.074, -0.017], [-0.05, -0.024], [0.03, -0.02], [0.072, -0.03], [0.08, 0.0], [0.066, 0.025], [0, 0.033], [-0.07, 0.024]] : [[-0.074, -0.026], [-0.03, -0.018], [0.05, -0.012], [0.086, 0.002], [0.09, 0.02], [0.05, 0.026], [-0.03, 0.02], [-0.072, 0.012]];
    let b = extrude(o, H ? 0.085 : 0.075, 0.011).warp((x, y, z) => [x, y, z + 2.1 * x * x + 0.25 * max(0, x) * abs(x) - 0.35 * x * 0.35], 0.06).displace((x, y, z) => 0.0045 * fbm3(x * 26, y * 30, z * 26, 2, sd + s) - 0.004 * smoothstep(0.006, 0, abs(x - 0.02 * s - y * 0.35)) * smoothstep(0, 0.03, y), 0.008);
    return b.at(0.083, 0.838, H ? 0.243 : 0.246);
  };
  add('browL', brow(1), 'stone', { pivot: 'browL', res: 0.0042, tris: [380, 100, 30], paint: flat(0.86), ao: 0.08, edge: 0.01 });
  add('browR', brow(2).rot(0, 0, 0).mirrorX().keep(box(1, 4, 1, 0).at(-0.5, 0, 0.5)), 'stone', { pivot: 'browR', res: 0.0042, tris: [380, 100, 30], paint: flat(0.7), ao: 0.08, edge: 0.01 });

  // jaw: one great sill stone, loose in its bay
  let jaw = box(0.21, 0.135, 0.13, 0.012).at(0, 0.5195, 0.19).displace((x, y, z) => -1.35 * x * x * smoothstep(0.17, 0.24, z), 0.016);
  jaw = H ? jaw.add(sweep([[-0.095, 0.57, 0.232], [-0.045, 0.577, 0.262], [0, 0.575, 0.268], [0.045, 0.577, 0.262], [0.095, 0.57, 0.232]], { r: [0.01, 0.015, 0.016, 0.015, 0.01] }), 0.014).add(ellipsoid(0.056, 0.036, 0.04).at(0, 0.497, 0.248), 0.03).cut(ellipsoid(0.006, 0.022, 0.012).at(0, 0.488, 0.292), 0.012)
    : jaw.add(sweep([[-0.096, 0.563, 0.23], [-0.05, 0.576, 0.258], [0, 0.578, 0.266], [0.05, 0.576, 0.258], [0.096, 0.563, 0.23]], { r: [0.008, 0.013, 0.014, 0.013, 0.008] }), 0.012);
  jaw = jaw.displace((x, y, z) => 0.0035 * fbm3(x * 21, y * 21, z * 21, 3, sd + 9) - 0.006 * smoothstep(0.005, 0, abs(x + (H ? 0.066 : -0.07) + 0.5 * (y - 0.5) + 0.008 * noise3(3, y * 40, 1, 2))) * smoothstep(H ? 0.47 : 0.5, 0.55, y), 0.01);
  if (!H) { // wave beard, five breakers cut in shallow relief and undercut at the tips
    const lk = []; for (const [x, len, k] of [[0, 0.128, 0], [0.031, 0.118, 1], [0.061, 0.098, 1], [0.087, 0.07, 1]]) for (const s of k ? [-1, 1] : [1]) lk.push(sweep([[x * 0.75 * s, 0.545, 0.247 - x * 0.12], [x * s, 0.515, 0.268 - x * 0.25], [x * 1.02 * s, 0.54 - len * 0.72, 0.276 - x * 0.35], [(x + 0.006) * s, 0.53 - len, 0.27 - x * 0.35], [(x + 0.026) * s, 0.529 - len, 0.274 - x * 0.4], [(x + 0.034) * s, 0.543 - len, 0.278 - x * 0.42]], { r: [0.012, 0.022, 0.022, 0.017, 0.006], flat: 0.8, up: [0, 0, 1] }));
    jaw = jaw.add(smoothUnion(0.004, ...lk), 0.006);
  }
  add('jaw', jaw, 'stone', { pivot: 'jaw', res: 0.004, tris: [H ? 900 : 1500, H ? 210 : 460, H ? 50 : 70], paint: flat(H ? 0.64 : 0.8), ao: 0.09, edge: 0.01, lipschitz: 2 });
  if (H) { // moustache: a pair of scroll corbels
    const vol = [], c = [0.106, 0.643]; for (let i = 0; i <= 9; i++) { const a = -PI * 0.62 + i / 9 * PI * 2.15, r = lerp(0.027, 0.008, i / 9); vol.push([c[0] + cos(a) * r, c[1] + sin(a) * r, 0.238 - i * 0.0006 - (cos(a) * r) * 0.7]); }
    const st = sweep([[0.006, 0.648, 0.268], [0.032, 0.638, 0.276], [0.066, 0.618, 0.264], ...vol], { r: [0.017, 0.025, 0.026, 0.022, 0.0165, 0.0145, 0.0125, 0.0115, 0.011], per: 3 }).mirrorX();
    add('stache', st, 'stone', { pivot: 'lip', res: 0.0036, tris: [950, 230, 50], paint: flat(0.95), ao: 0.06, edge: 0.008 });
  }
  // portcullis behind the jaw
  const teeth = []; for (let i = -3; i <= 3; i++) teeth.push(box(0.011, 0.1, 0.009, 0.002).at(i * 0.027, 0.565, 0.196), roundCone([i * 0.027, 0.515, 0.196], [i * 0.027, 0.497, 0.196], 0.006, 0.001)); teeth.push(box(0.19, 0.01, 0.007, 0.002).at(0, 0.545, 0.196));

  // ---------------------------------------------------------------- crown: corbel table, parapet, merlons
  const CR = H ? 0.328 : 0.318, flags = (x, y, z) => { if (y < 1.045 || y > 1.07 || hypot(x, z) > 0.25) return 0; const a = abs(x / 0.09 - round(x / 0.09)) * 0.09, b = abs(z / 0.09 - round(z / 0.09)) * 0.09; return -0.004 * smoothstep(0.006, 0.001, min(a, b)); };
  add('coreCrown', drum(plan, [[0.2, 0.944], [0.249, 0.944], [0.252, 0.948], [0.252, 0.96], [0.248, 0.965], [0.248, 1.0], [0.254, 1.03], [0.3, 1.036], [CR + 0.008, 1.04], [CR + 0.014, 1.049], [CR + 0.008, 1.058], [CR - 0.0085, 1.062], [CR - 0.0085, 1.146], [CR - 0.0635, 1.146], [CR - 0.0635, 1.056], [0.05, 1.056], [0.05, 1.0], [0.2, 1.0]], 0.0012).displace(flags, 0.005), 'stone', { pivot: 'crown', res: 0.012, tris: [40, 40, 40], ao: 0.12, edge: 0.012, paint: flat(0.45) });

  // ---------------------------------------------------------------- what burns in the crown
  if (H) {
    const bowl = lathe([[0, 1.075], [0.05, 1.075], [0.094, 1.1], [0.126, 1.145], [0.13, 1.156], [0.12, 1.156], [0.088, 1.108], [0, 1.09]], 0.002), rib = sweep([[0, 1.05, 0.104], [0, 1.085, 0.092], [0, 1.13, 0.124], [0, 1.176, 0.142], [0, 1.19, 0.136]], { r: 0.0068, flat: 0.6, up: [1, 0, 0] }).radial(8);
    add('basket', union(bowl, rib, torus(0.13, 0.007, 0.008).at(0, 1.152, 0), torus(0.103, 0.006).at(0, 1.056, 0)), 'metalDark', { pivot: 'crown', res: 0.0042, tris: [1100, 210, 60], ao: 0.08 });
    const r = rng(3), coals = []; for (let i = 0; i < 17; i++) { const a = i * 2.4, d = 0.096 * sqrt((i + 0.5) / 17), w = 0.034 + r() * 0.014; coals.push(box(w, w * (0.6 + r() * 0.3), w * (0.75 + r() * 0.3), 0.005).rot(r() * 3, r() * 3, r() * 3).at(sin(a) * d, 1.176 - d * 0.22 + r() * 0.012, cos(a) * d)); }
    add('coals', union(...coals).displace((x, y, z) => 0.0035 * fbm3(x * 45, y * 45, z * 45, 2, 5), 0.005), 'coal', { pivot: 'crown', res: 0.0042, tris: [640, 130, 40], ao: 0.03, edge: 0.01 });
    add('glow', ellipsoid(0.115, 0.034, 0.115).at(0, 1.137, 0).displace((x, y, z) => 0.006 * noise3(x * 40, 1, z * 40, 3), 0.007), 'glow', { pivot: 'crown', res: 0.006, tris: [160, 50, 20], ao: 0 });
  } else {
    const lens = lathe([[0, 1.078], [0.046, 1.078], ...[0, 1, 2, 3, 4, 5, 6].flatMap((i) => { const y = 1.085 + i * 0.0165, r = 0.066 - 0.0022 * (i - 3) ** 2 * 0.8; return [[r, y], [r - 0.009, y + 0.0125]]; }), [0.04, 1.206], [0, 1.206]], 0.0015);
    add('glow', lens, 'glow', { pivot: 'crown', res: 0.0034, tris: [800, 150, 40], ao: 0.04, edge: 0.007 });
    const post = box(0.009, 0.15, 0.011, 0.002).at(0, 1.135, 0.083).radial(8), cage = union(post, torus(0.083, 0.006, 0.008).at(0, 1.07, 0), torus(0.083, 0.005, 0.007).at(0, 1.2, 0), torus(0.0835, 0.0036, 0.0045).at(0, 1.136, 0), lathe([[0, 1.2], [0.092, 1.2], [0.096, 1.207], [0.076, 1.225], [0.05, 1.245], [0.028, 1.255], [0.022, 1.262], [0.025, 1.27], [0.02, 1.279], [0.007, 1.288], [0.004, 1.3], [0, 1.3]], 0.0015).displace((x, y, z) => (y < 1.247 && y > 1.206 ? -0.004 * abs(sin(atan2(x, z) * 4)) ** 8 : 0), 0.005), cylinder(0.098, 0.012, 0.003).at(0, 1.058, 0));
    add('basket', cage, 'metalDark', { pivot: 'crown', res: 0.0038, tris: [1200, 180, 50], ao: 0.07 });
  }

  // ---------------------------------------------------------------- arms: trunnion joints, dressed blocks, great fists
  // side view outlines (z forward, y up) extruded across x
  const across = (pts, w, r) => extrude(pts, w, r).rot(0, -PI / 2, 0); // outline [z, y]
  const limbCut = (s, a, b, ts, seed) => { const d = [b[1] - a[1], b[2] - a[2]], l2 = d[0] ** 2 + d[1] ** 2; return s.displace((x, y, z) => { const t = ((y - a[1]) * d[0] + (z - a[2]) * d[1]) / l2 * sqrt(l2); let e = 1, k = 0; for (const q of ts) { e = min(e, abs(t - q)); if (t > q) k++; } const arr = 1 - sqrt(max(0, 1 - (1 - clamp(e / 0.008)) ** 2)); return -0.0085 * arr + (hash3(k, 3, 1, seed) - 0.5) * 0.007 * smoothstep(0, 0.008, e) + 0.003 * fbm3(x * 20, y * 20, z * 20, 2, seed); }, 0.014); };
  const lean = (s, a, b) => s.at(a[0], 0, 0).lean((y) => (b[0] - a[0]) * clamp((a[1] - y) / (a[1] - b[1]), -0.4, 1.4), null, 0.06);
  for (const side of [1, -1]) {
    const L = side > 0 ? 'L' : 'R', q = sd + (side > 0 ? 60 : 80), flip = (s) => (side > 0 ? s : shape((x, y, z) => s.f(-x, y, z), [-s.b[3], s.b[1], s.b[2], -s.b[0], s.b[4], s.b[5]]));
    let up = across([[-0.05, 0.655], [-0.066, 0.53], [-0.07, 0.462], [0.0, 0.452], [0.034, 0.52], [0.05, 0.655]], 0.086, 0.012); up = lean(up, S, E);
    up = limbCut(up, S, E, [0.075, 0.152], q);
    up = up.add(cylinder(0.076, 0.082, 0.011).rot(0, 0, PI / 2).at(S[0] + 0.006, S[1], 0).displace((x, y, z) => 0.003 * fbm3(x * 22, y * 22, z * 22, 2, q) - 0.004 * smoothstep(0.004, 0.001, abs(hypot(y - S[1], z) - 0.052)) * (x > S[0] ? 1 : 0), 0.006), 0.003).add(cylinder(0.05, 0.05, 0.007).rot(0, 0, PI / 2).at(E[0], E[1], E[2]), 0.004);
    add(`arm${L}`, flip(up), 'stone', { pivot: `arm${L}`, res: 0.0044, tris: [740, 160, 40], paint: (x, y) => 0.37 * hash3(floor((S[1] - y) / 0.077) + 9, 2, 2, q), ao: 0.1, edge: 0.011, lipschitz: 2 });
    // forearm: clevis cheeks around the elbow, then a buttress widening to the wrist
    const fo = H ? [[-0.082, 0.452], [-0.092, 0.42], [-0.05, 0.33], [0.0, 0.262], [0.108, 0.3], [0.07, 0.38], [0.016, 0.452], [-0.03, 0.478]] : [[-0.078, 0.455], [-0.1, 0.405], [-0.04, 0.32], [0.008, 0.262], [0.1, 0.298], [0.056, 0.39], [0.012, 0.452], [-0.03, 0.474]];
    let fr = lean(across(fo, 0.11, H ? 0.017 : 0.012), E, W); fr = limbCut(fr, E, W, [0.062, 0.115], q + 5);
    fr = fr.cut(box(0.054, 0.085, 0.16, 0.004).at(E[0], E[1] + 0.012, E[2]), 0.003);
    add(`fore${L}`, flip(fr), 'stone', { pivot: `fore${L}`, res: 0.0044, tris: [840, 185, 50], paint: (x, y) => 0.37 * hash3(floor((E[1] + 0.05 - y) / 0.06) + 3, 4, 2, q), ao: 0.1, edge: 0.011, lipschitz: 2 });
    // fist, thumb forward, knuckles down. Local frame: x out, y up, z forward.
    const f = [], th = []; f.push(box(0.074, 0.094, 0.118, 0.018).at(0.006, 0.016, -0.002));
    for (let i = 0; i < 4; i++) { const z = 0.041 - i * 0.0285, r = [0.0165, 0.0172, 0.0165, 0.0145][i], k = [0, -0.003, -0.001, 0.004][i]; f.push(sweep([[0.036, 0.012 + k, z], [0.034, -0.032 + k, z], [0.008, -0.05 + k, z], [-0.028, -0.043 + k, z], [-0.044, -0.014, z], [-0.036, 0.012, z]], { r: [r * 0.8, r * 1.06, r, r, r * 0.98, r * 0.8], per: 3 }).displace((x, y) => -0.0032 * smoothstep(0.004, 0, min(abs(x - 0.012), abs(y + 0.018) + (x > 0 ? 1 : 0))), 0.004)); }
    th.push(sweep([[0.022, 0.048, 0.044], [0.018, 0.016, 0.064], [-0.006, -0.014, 0.071], [-0.03, -0.022, 0.062]], { r: [0.02, 0.0205, 0.0185, 0.014], per: 3 }).displace((x, y) => -0.003 * smoothstep(0.004, 0, abs(y + 0.004 - x * 0.4)), 0.004));
    let fist = smoothUnion(0.0045, ...f).add(union(...th), 0.004).displace((x, y, z) => 0.0028 * fbm3(x * 26, y * 26, z * 26, 2, q + 9), 0.004).rot(0.16, 0, 0).at(...FIST);
    add(`fist${L}`, flip(fist), 'stone', { pivot: `hand${L}`, res: 0.0038, tris: [1060, 250, 50], paint: flat(side > 0 ? 0.72 : 0.6), ao: 0.07, edge: 0.009 });
    // metal: trunnion boss, elbow pin, wrist band
    const boss = union(lathe([[0, 0], [0.032, 0], [0.034, 0.005], [0.028, 0.011], [0.02, 0.013], [0.017, 0.019], [0.008, 0.023], [0, 0.023]], 0.001).rot(0, 0, -PI / 2).at(S[0] + 0.044, S[1], S[2]), ...[0, 1, 2, 3, 4, 5].map((i) => sphere(0.0042).at(S[0] + 0.054, S[1] + 0.0268 * cos(i * PI / 3), 0.0268 * sin(i * PI / 3))));
    add(`boss${L}`, flip(boss), 'metal', { pivot: `arm${L}`, res: 0.0032, tris: [260, 50, 14], ao: 0.04 });
    const pin = union(cylinder(0.021, 0.128, 0.004).rot(0, 0, PI / 2).at(...E), cylinder(0.013, 0.138, 0.003).rot(0, 0, PI / 2).at(...E));
    const wn = atan2(W[2] - E[2], E[1] - W[1]); // forearm slope in the zy plane
    const nails = union(...[-0.034, 0.034].flatMap((z) => [rivet(0.0068).rot(0, PI / 2, 0).at(0.0645, 0, z), rivet(0.0068).at(z, 0, 0.0665)])).rot(-wn, 0, 0).at(W[0], W[1] - 0.002, W[2]); // the band itself is made in src/pieces/rook.js
    add(`pin${L}`, flip(union(pin, nails)), 'metalDark', { pivot: `fore${L}`, res: 0.0038, tris: [300, 64, 20], ao: 0.05 });
  }

  // ---------------------------------------------------------------- belt, shield, keys or chain
  const beltY = 0.352, bR = 0.2585, onWall = (th, y, out = 0) => { const s = sin(th), c = cos(th); let r = 0.3; for (let i = 0; i < 24; i++) r -= (plan(s * r, c * r) - out) * 0.9; return [s * r, y, c * r]; };
  if (H) {
    // the belt itself is an exact turned ring made in src/pieces/rook.js
  } else {
    const n = 30, links = []; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 2 * PI, p = onWall(a, beltY - 0.006 + 0.008 * cos(a * 2), 0.2645); const l = shape((x, y, z) => { const X = max(0, abs(x) - 0.0135), q = hypot(X, y) - 0.0135; return hypot(q, z) - 0.0062; }, [-0.034, -0.02, -0.0065, 0.034, 0.02, 0.0065]).rot(i & 1 ? PI / 2 - 0.35 : 0.35, 0, 0); links.push(l.rot(0, a, 0).at(...p)); }
    add('belt', union(...links), 'metalDark', { pivot: 'torso', res: 0.0032, tris: [1700, 150, 50], ao: 0.05 });
  }
  const bright = [], dark = [];
  if (H) {
    const out = heater(0.178, 0.226), at = (s) => bendZ(s, 2.0).rot(-0.1, 0, 0).at(0, 0.297, 0.297);
    add('shield', at(extrude(out, 0.014, 0.003).displace((x, y, z) => (z > 0 ? 0.0065 * (1 - smoothstep(0, 0.09, hypot(x, y * 0.7))) : 0), 0.008)), 'enamel', { pivot: 'torso', res: 0.004, tris: [400, 90, 34], ao: 0.06 });
    const E2 = extrude(out, 0.022, 0.004), inner = extrude(out.map(([x, y]) => [x * 0.86, y * 0.87 + 0.001]), 0.1, 0.002);
    const flame = [[0, 0.068], [0.013, 0.042], [0.028, 0.02], [0.034, -0.008], [0.026, -0.034], [0.009, -0.047], [-0.011, -0.046], [-0.027, -0.032], [-0.032, -0.006], [-0.021, 0.014], [-0.017, 0.003], [-0.006, 0.024]], heart = [[0.003, 0.012], [0.012, -0.008], [0.011, -0.026], [0, -0.034], [-0.012, -0.024], [-0.01, -0.006]];
    bright.push(at(union(E2.cut(inner, 0.002), extrude(spline(flame, 4, true), 0.012, 0.004).cut(extrude(spline(heart, 4, true), 0.05, 0.001), 0.003).at(0, 0.002, 0.014), ...[[-0.081, 0.06], [0.081, 0.06], [-0.079, -0.02], [0.079, -0.02], [-0.055, -0.08], [0.055, -0.08], [0, 0.084], [0, -0.127]].map(([x, y]) => rivet(0.0052).at(x, y, 0.012)))));
    // warden's keys on the right hip
    const kp = [-0.62, 0.314], hang = (s, r = 0.281) => s.at(0, 0, r).rot(0.0, kp[0], 0).at(0, kp[1], 0);
    const key = (len, bow) => union(torus(bow, 0.0036, 0.0036).rot(PI / 2, 0, 0).at(0, -bow, 0), cylinder(0.0042, len, 0.001).at(0, -2 * bow - len / 2, 0), torus(0.0048, 0.0022).at(0, -2 * bow - 0.008, 0), box(0.016, 0.0055, 0.0055, 0.001).at(0.009, -2 * bow - len + 0.005, 0), box(0.012, 0.0055, 0.0055, 0.001).at(0.007, -2 * bow - len + 0.0155, 0));
    const ring2 = torus(0.021, 0.0035).rot(PI / 2, 0.25, 0).at(0, -0.021, 0.003); add('keys', union(hang(ring2), hang(key(0.06, 0.012).rot(0, 0.2, 0.2).at(0.004, -0.036, 0.008)), hang(key(0.05, 0.0105).rot(0, -0.3, -0.24).at(-0.006, -0.036, 0.001))), 'metal', { pivot: 'keys', res: 0.0024, tris: [480, 90, 20], ao: 0.03, occlude: false });
    dark.push(hang(sweep([[0, 0.02, -0.004], [0, 0.012, 0.008], [0, -0.002, 0.008], [0, -0.003, -0.002]], { r: 0.0042 })));
    // a ring of studs on the belt
    for (let i = 0; i < 22; i++) { const a = (i + 0.5) / 22 * 2 * PI; if (abs(a) > 0.36 && abs(a - 2 * PI) > 0.36 && abs(a - 2 * PI - kp[0]) > 0.06) bright.push(rivet(0.0068).at(0, 0.352, 0.2628).rot(0, a, 0)); }
  } else {
    const at = (s) => s.rot(-0.07, 0, 0).at(0, 0.257, 0.296);
    add('shield', at(shape((x, y, z) => { const r = hypot(x, y), c = z - 0.012 * (1 - (r / 0.09) ** 2); return smax(abs(c) - 0.006, r - 0.088, 0.004) * 0.92; }, [-0.09, -0.09, -0.02, 0.09, 0.09, 0.026])), 'enamel', { pivot: 'torso', res: 0.004, tris: [380, 90, 34], ao: 0.06 });
    const tail = (s) => sweep([[0, -0.05, 0], [0.024 * s, -0.046, 0], [0.044 * s, -0.026, 0], [0.05 * s, -0.004, 0]], { r: [0.0085, 0.008, 0.0065, 0.004], per: 4 });
    const anc = union(box(0.0125, 0.096, 0.012, 0.004).at(0, -0.004, 0), box(0.058, 0.01, 0.011, 0.004).at(0, 0.028, 0), torus(0.011, 0.0042).rot(PI / 2, 0, 0).at(0, 0.054, 0), tail(1), tail(-1), ...[1, -1].map((s) => extrude([[0.034, -0.012], [0.052, 0.012], [0.062, -0.016]].map(([x, y]) => [x * s, y]).sort((a, b) => 0), 0.009, 0.002)));
    bright.push(at(union(torus(0.086, 0.0085, 0.0085).rot(PI / 2, 0, 0), torus(0.0705, 0.0028).rot(PI / 2, 0, 0).at(0, 0, 0.0105), anc.at(0, 0, 0.0215), ...Array.from({ length: 10 }, (_, i) => rivet(0.005).at(sin((i + 0.5) * PI / 5) * 0.078, cos((i + 0.5) * PI / 5) * 0.078, 0.012)))));
  }
  // tie-rod plates on the flanks
  for (const [th, y] of [[2.36, 0.655], [-2.36, 0.655], [2.36, 0.48], [-2.36, 0.48]]) { const p = onWall(th, y, 0.2425), arms = H ? [0.6, -0.6] : [0, PI / 2]; dark.push(union(...arms.map((a) => box(0.0165, 0.094, 0.012, 0.003).rot(0, 0, a)), cylinder(0.0165, 0.026, 0.004).rot(PI / 2, 0, 0)).rot(0, th, 0).at(p[0], p[1], p[2])); }
  add('irons', union(...teeth, ...dark), 'metalDark', { pivot: 'torso', res: 0.0034, tris: [600, 150, 36], ao: 0.05 });
  add('fittings', union(...bright), 'metal', { pivot: 'torso', res: 0.0028, tris: [1250, H ? 270 : 280, 110], ao: 0.04, edge: 0.007 });
  const knocker = torus(0.0095, 0.0024).rot(PI / 2 - 0.1, 0, 0).at(-0.028, PLAT + 0.068, dz - 0.004);
  add('doorIron', union(...iron, knocker, sphere(0.0045).at(-0.028, PLAT + 0.078, dz - 0.002), ...pl), 'metal', { res: 0.0028, tris: [620, 150, 30], ao: 0.03, edge: 0.006 });
  return parts;
}

/** Points on the outside of each bone's stones: the falling tower rests on them. */
function feelers(parts, H) {
  const out = {}, dirs = []; for (let i = 0; i < 90; i++) { const y = 1 - (i + 0.5) / 45, a = i * 2.39996, r = sqrt(1 - y * y); dirs.push([sin(a) * r, y, cos(a) * r]); }
  for (const p of parts) {
    if (!/^(boss.|pin.|jaw|stache|face|arm.|fore.|fist.|shield|browL|browR)$/.test(p.name)) continue; const b = p.shape.b, c = [0, 1, 2].map((i) => (b[i] + b[i + 3]) / 2), R = hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2, pts = [];
    for (let oy = -2; oy <= 2; oy++) for (const d of dirs) { const o = [c[0], c[1] + oy * (b[4] - b[1]) / 5.2, c[2]]; let t = R * 1.7; for (let k = 0; k < 90; k++) { const f = p.shape.f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (f < 0.0012) break; t -= f * 0.6; if (t < 0) break; } if (t > 0) pts.push([0, 1, 2].map((i) => +(o[i] + d[i] * t).toFixed(4))); }
    const keep = new Set(); for (const d of dirs) { let m = -9, k = 0; pts.forEach((q, i) => { const v = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; if (v > m) { m = v; k = i; } }); keep.add(k); }
    (out[p.pivot ?? 'body'] ??= []).push(...[...keep].map((i) => pts[i]));
  }
  for (let i = 0; i < 40; i++) for (const y of [0.0004, 0.022, 0.09]) (out.body ??= []).push([+(sin(i * PI / 20) * (y > 0.05 ? 0.382 : y > 0.01 ? 0.3905 : 0.373)).toFixed(4), y, +(cos(i * PI / 20) * (y > 0.05 ? 0.382 : y > 0.01 ? 0.3905 : 0.373)).toFixed(4)]);
  out.crown = []; for (const y of [1.05, 1.16, 1.295]) for (let i = 0; i < 40; i++) { const a = i * PI / 20, k = H ? 1 : 1 / max(...OCT.map(([s, c]) => abs(sin(a) * s + cos(a) * c))), r = (y < 1.1 ? (H ? 0.3435 : 0.333) : H ? 0.339 : 0.321) * k; out.crown.push([+(sin(a) * r).toFixed(4), y, +(cos(a) * r).toFixed(4)]); }
  return out;
}

const child = process.argv.some((a) => a.startsWith('--__part'));
for (const court of ['hearth', 'tide']) {
  const parts = build(court), mir = (p, s) => [p[0] * s, p[1], p[2]];
  const pivots = { body: [0, 0, 0], torso: { at: [0, 0.345, 0], parent: 'body' }, crown: { at: [0, 0.965, 0], parent: 'torso' }, jaw: { at: [0, 0.53, 0.1], parent: 'torso' }, lip: { at: [0, 0.63, 0.24], parent: 'torso' }, lids: { at: [0, EYE[1], EYE[2]], parent: 'torso' }, keys: { at: [-0.163, 0.32, 0.229], parent: 'torso' } };
  for (const [L, s] of [['L', 1], ['R', -1]]) Object.assign(pivots, { [`brow${L}`]: { at: [0.083 * s, 0.838, 0.24], parent: 'torso' }, [`eye${L}`]: { at: mir(EYE, s), parent: 'torso' }, [`arm${L}`]: { at: mir(S, s), parent: 'torso' }, [`fore${L}`]: { at: mir(E, s), parent: `arm${L}` }, [`hand${L}`]: { at: mir(W, s), parent: `fore${L}` } });
  await bake({ out: 'rook', name: `rook-${court}`, parts, pivots, anchors: { crown: { at: [0, 1.3, 0], pivot: 'crown' }, fistL: { at: FIST, pivot: 'handL' }, fistR: { at: mir(FIST, -1), pivot: 'handR' } }, meta: child ? {} : { eye: EYE, wrist: W, wristTilt: -atan2(W[2] - E[2], E[1] - W[1]), eyeR: EYE_R, feelers: feelers(parts, court === 'hearth') } });
}
