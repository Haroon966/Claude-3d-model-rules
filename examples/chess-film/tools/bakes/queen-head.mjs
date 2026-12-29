// Queen's head, sculpted in head units: 1 = 0.1 board units, origin midway between the eyes, +z forward.
// toPiece() puts a head-unit Shape in piece space.
import { shape, sphere, ellipsoid, box, roundCone, sweep, extrude, smoothUnion, union, spline, smoothstep, gouges } from '../sculpt/index.mjs';

export const HEAD_AT = [0, 1.47, 0.012], HEAD_SCALE = 0.1;
export const toPiece = (s) => s.scale(HEAD_SCALE).at(...HEAD_AT);
export const EYE = [0.385, 0, 0.68], EYE_R = 0.235; // must match src/pieces/queen.js

// Eye opening seen from the front, relative to the eye centre. Inner corner at -x. Upper lid sits low: she measures people.
const upper = [[-0.235, -0.05], [-0.15, 0.036], [-0.03, 0.084], [0.1, 0.08], [0.2, 0.046], [0.262, 0.012]];
const lower = [[0.262, 0.012], [0.17, -0.048], [0.05, -0.08], [-0.08, -0.082], [-0.18, -0.066], [-0.235, -0.05]];
const tilt = ([x, y]) => [x, y + 0.055 * x]; upper.forEach((q, i) => { upper[i] = tilt(q); }); lower.forEach((q, i) => { lower[i] = tilt(q); });
const almond = [...spline(upper, 6).slice(0, -1), ...spline(lower, 6).slice(0, -1)];
const opening = extrude(almond, 0.9, 0.004).at(EYE[0], EYE[1], EYE[2] + 0.45);
const onLid = (pts, r) => pts.map(([x, y]) => [EYE[0] + x, EYE[1] + y, EYE[2] + Math.sqrt(Math.max(0.0036, r * r - x * x - y * y))]);

/** Round tube with an even surface (sweep with flat = 1 shows its segments). */
const tube = (pts, r, per = 6) => sweep(pts, { r, flat: 0.985, up: [0.3, 0.2, 1], per });

export function buildHead({ tide }) {
  const cranium = ellipsoid(0.86, 0.98, 1.1).at(0, 0.38, -0.17);
  const mask = ellipsoid(0.7, 0.84, 0.76).at(0, -0.28, 0.2);
  const muzzle = ellipsoid(0.34, 0.42, 0.34).at(0, -0.74, 0.665);
  const chin = ellipsoid(0.15, 0.13, 0.15).at(0, -1.085, 0.8);
  const half = smoothUnion(0.3,
    tube([[0.66, -0.36, 0], [0.585, -0.7, 0.16], [0.36, -0.98, 0.45], [0.1, -1.1, 0.7]], [0.06, 0.1, 0.1, 0.09]),
    ellipsoid(0.27, 0.26, 0.26).rot(0, 0.5, 0.2).at(0.43, -0.42, 0.55),   // cheek
    ellipsoid(0.2, 0.09, 0.2).rot(0, 0.6, 0.3).at(0.575, -0.2, 0.545));     // cheekbone
  const brow = tube([[0.1, 0.17, 0.86], [0.27, 0.27, 0.835], [0.47, 0.29, 0.72], [0.64, 0.2, 0.5]], [0.05, 0.065, 0.06, 0.04]);
  const nose = smoothUnion(0.09, tube([[0, 0.16, 0.86], [0, -0.05, 0.94], [0, -0.25, 1.06], [0, -0.37, 1.145]], [0.055, 0.056, 0.066, 0.07]), ellipsoid(0.078, 0.066, 0.075).at(0, -0.385, 1.165), ellipsoid(0.046, 0.055, 0.1).rot(0, 0.3, 0).at(0.09, -0.42, 1.02).mirrorX(), ellipsoid(0.1, 0.06, 0.15).at(0, -0.42, 0.99));
  const ear = smoothUnion(0.04,
    tube([[0.78, -0.05, 0.02], [0.84, 0.12, -0.04], [0.9, 0.17, -0.18], [0.91, 0.02, -0.28], [0.86, -0.2, -0.2], [0.79, -0.33, -0.06]], [0.03, 0.045, 0.05, 0.05, 0.045, 0.06]),
    ellipsoid(0.03, 0.2, 0.15).rot(0, 0.35, 0.1).at(0.82, -0.06, -0.12),
    ellipsoid(0.03, 0.05, 0.035).at(0.825, -0.12, 0.03));
  let s = smoothUnion(0.42, cranium, mask, half.mirrorX(), muzzle).add(chin, 0.2).add(brow.mirrorX(), 0.24)
    .cut(ellipsoid(0.24, 0.13, 0.2).rot(0, 0.35, 0.08).at(0.37, 0.02, 1.0).mirrorX(), 0.24)  // sockets
    .add(nose, 0.13)
    .add(ear.mirrorX(), 0.05);
  // neck, with a hint of the two muscles that run from behind the ear to the collarbone
  s = s.add(roundCone([0, -2.35, -0.3], [0, -0.85, -0.2], 0.46, 0.41), 0.22)
    .add(tube([[0.5, -0.66, -0.2], [0.33, -1.4, 0.05], [0.1, -2.15, 0.13]], [0.09, 0.09, 0.07]).mirrorX(), 0.22);
  // eyelids: a thin shell over the eyeball, opened by the almond, with a crease above
  const plane = (sgn) => shape((x, y, z) => sgn * (y - EYE[1] - 0.01 - 0.055 * (x - EYE[0])), [-2, -3, -2, 2, 2, 2]);
  s = s.add(smoothUnion(0.2, ellipsoid(0.23, 0.09, 0.1).rot(0, 0.35, 0.1).at(0.4, -0.17, 0.79), ellipsoid(0.12, 0.09, 0.1).at(0.2, -0.17, 0.83)).mirrorX(), 0.2)   // fills the hollow under the eye
    .add(smoothUnion(0.03, sphere(EYE_R + 0.034).at(...EYE).keep(plane(-1), 0.02), sphere(EYE_R + 0.02).at(...EYE)).mirrorX(), 0.1);
  s = s.cut(tube(onLid([[-0.2, 0.055], [-0.08, 0.158], [0.08, 0.165], [0.22, 0.1]], EYE_R + 0.052), [0.006, 0.014, 0.015, 0.008]).mirrorX(), 0.03);
  const rim = tube(onLid(upper, EYE_R + 0.03), [0.008, 0.016, 0.02, 0.021, 0.02, 0.01]);
  s = s.add(rim.mirrorX(), 0.016);
  s = s.cut(opening.cut(sphere(EYE_R - 0.05).at(...EYE), 0).mirrorX(), 0.03);
  s = s.cut(sphere(0.02).at(EYE[0] - 0.235, EYE[1] - 0.052, EYE[2] + 0.17).mirrorX(), 0.012); // tear duct
  // mouth: the corner on her left is pulled up a little
  const smirk = (x, y, z) => [x, y - 0.075 * smoothstep(0.04, 0.3, x) + 0.004 * smoothstep(0.05, 0.3, -x), z];
  const upperLip = smoothUnion(0.03, tube([[0.0, -0.733, 1.02], [0.065, -0.716, 1.022], [0.165, -0.748, 0.966], [0.275, -0.78, 0.852]], [0.036, 0.044, 0.036, 0.01]).mirrorX());
  const lowerLip = smoothUnion(0.03, tube([[0, -0.852, 1.0], [0.085, -0.846, 0.99], [0.18, -0.812, 0.936], [0.27, -0.784, 0.852]], [0.05, 0.048, 0.034, 0.008]).mirrorX());
  const lips = smoothUnion(0.02, upperLip, lowerLip).warp(smirk, 0.06);
  s = s.cut(tube([[0, -0.5, 1.09], [0, -0.67, 1.065]], [0.028, 0.03]), 0.06)                         // philtrum
    .cut(ellipsoid(0.17, 0.04, 0.06).at(0, -0.955, 1.02), 0.12)                                      // below the lower lip
    ;
  const plain = s.add(lips, 0.05);
  const depth = (x, y) => { let z = 1.4; for (let i = 0; i < 50; i++) z -= plain.f(x, y, z) * 0.6; return z; };
  const groove = tube([-0.275, -0.2, -0.1, 0, 0.1, 0.2, 0.275].map((x) => { const y = -0.785 + 0.075 * smoothstep(0.04, 0.3, x) - 0.004 * smoothstep(0.05, 0.3, -x); return [x, y, depth(x, y) + 0.004]; }), [0.012, 0.024, 0.03, 0.032, 0.03, 0.024, 0.012]);
  s = s.add(lips.round(-0.017), 0.05).cut(groove, 0.03)
    .cut(ellipsoid(0.028, 0.02, 0.05).rot(0.3, 0.3, 0.25).at(0.055, -0.465, 1.09).mirrorX(), 0.025)  // nostrils
    .cut(sphere(0.018).at(0.29, -0.776, 0.84).mirrorX().warp(smirk, 0.06), 0.05);
  s = s.displace((x, y, z) => 0.006 * gouges(x * 0.1, y * 0.1, z * 0.1, 15, 3), 0.01);
  // painted lips: a thin mesh laid over the carved ones, folded into the mouth line so the edge stays crisp
  const plainF = plain.f, front = (x, y) => { let z = 1.4; for (let i = 0; i < 50; i++) z -= plainF(x, y, z) * 0.6; return z; };
  const line = (k) => { const c = spline(k, 12); return (x) => { for (let i = 1; i < c.length; i++) if (x <= c[i][0]) { const t = (x - c[i - 1][0]) / (c[i][0] - c[i - 1][0] || 1); return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t; } return c[c.length - 1][1]; }; };
  const W = 0.285, top = line([[0, -0.693], [0.05, -0.677], [0.095, -0.676], [0.18, -0.714], [0.25, -0.76], [W, -0.783]]), mid = line([[0, -0.79], [0.06, -0.781], [0.13, -0.787], [0.22, -0.785], [W, -0.784]]), bot = line([[0, -0.905], [0.08, -0.901], [0.16, -0.873], [0.24, -0.814], [W, -0.785]]);
  const C = 24, rowsOf = (edge, up) => [[0, -0.02], [0.05, 0.004], [0.3, 0.008], [0.62, 0.009], [0.9, 0.006], [1, -0.003]].map(([t, o]) => Array.from({ length: C + 1 }, (_, i) => { const u = i / C * 2 - 1, x0 = W * u * (1 - 0.0 * up), a = Math.abs(x0), e = edge(a), m = mid(a), y0 = e + (m - e) * t, taper = smoothstep(1, 0.86, Math.abs(u)), y = y0 + 0.075 * smoothstep(0.04, 0.3, x0) - 0.004 * smoothstep(0.05, 0.3, -x0); return [x0, y, front(x0, y) + (o > 0 ? o * taper - 0.004 * (1 - taper) : o)]; }));
  const lipMesh = [rowsOf(top, 1), rowsOf(bot, 0).reverse()];
  // clean rims round the eye opening, in the colour of the skin
  const rimLines = [-1, 1].flatMap((m) => [[lower, EYE_R + 0.014, 0.0145], [upper, EYE_R + 0.022, 0.015], [upper.map(([x, y]) => [x, y + 0.016]), EYE_R + 0.034, 0.02]].map(([c, r, w]) => ({ pts: spline(onLid(c, r), 3).map(([x, y, z]) => [m * x, y, z]), w })));
  const lashes = union(tube(onLid(upper.map(([x, y]) => [x * 1.02, y + 0.006]), EYE_R + 0.043), [0.006, 0.013, 0.017, 0.019, 0.019, 0.006]),
    sweep([[EYE[0] + 0.2, 0.052, 0.853], [EYE[0] + 0.27, 0.052, 0.79], [EYE[0] + 0.325, 0.092, 0.73]], { r: [0.015, 0.014, 0.004] })).mirrorX();
  const onFace = ([x, y]) => { let z = 1.4; for (let i = 0; i < 60; i++) z -= s.f(x, y, z) * 0.6; return [x, y, z]; };
  const browHair = sweep([[0.13, 0.2], [0.27, 0.29], [0.46, 0.345], [0.6, 0.315], [0.7, 0.24]].map(onFace), { r: [0.024, 0.038, 0.034, 0.025, 0.006], flat: 0.6, up: [0.35, 0.1, 1] }).mirrorX();
  return { head: s, lipMesh, rimLines, lashes, browHair };
}
