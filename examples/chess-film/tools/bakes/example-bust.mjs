// Example bake: a small bearded bust. It exercises every part of the kit; read it before writing a piece.
import { sphere, ellipsoid, roundCone, box, torus, cylinder, lathe, sweep, smoothUnion, union, spline, smoothstep, gouges, fbm3, rng, bake } from '../sculpt/index.mjs';

// ---- turned base and socle: spline the soft parts, keep hard steps as separate points
const base = lathe([[0, 0], [0.335, 0], [0.345, 0.012], [0.345, 0.05], [0.33, 0.064], [0.305, 0.07], ...spline([[0.3, 0.085], [0.305, 0.11], [0.285, 0.14], [0.2, 0.17], [0.14, 0.23], [0.125, 0.3], [0.15, 0.36]], 5), [0.17, 0.375], [0.17, 0.4], [0, 0.4]], 0.004);
const band = torus(0.318, 0.012, 0.011).at(0, 0.078, 0);

// ---- head, about 0.36 tall, centred near y = 1.0. Model +x only and mirror, then add asymmetry last.
const H = [0, 1.0, 0];
const cranium = ellipsoid(0.128, 0.142, 0.15).at(0, 1.045, -0.012);
const jaw = ellipsoid(0.098, 0.125, 0.105).at(0, 0.945, 0.032);
const half = smoothUnion(0.035,
  ellipsoid(0.05, 0.034, 0.045).at(0.072, 0.985, 0.088),                       // cheekbone
  sweep([[0.012, 1.052, 0.142], [0.05, 1.067, 0.138], [0.094, 1.045, 0.098]], { r: [0.016, 0.022, 0.012] }), // brow
);
const nose = smoothUnion(0.018, roundCone([0, 1.045, 0.137], [0, 0.985, 0.186], 0.014, 0.021), ellipsoid(0.017, 0.014, 0.019).at(0.02, 0.975, 0.16).mirrorX());
let head = smoothUnion(0.045, cranium, jaw, half.mirrorX())
  .add(roundCone([0, 0.7, -0.03], [0, 0.93, -0.01], 0.085, 0.075), 0.05)       // neck
  .cut(ellipsoid(0.033, 0.024, 0.03).at(0.05, 1.021, 0.143).mirrorX(), 0.022)  // eye sockets
  .add(nose, 0.022);
const eyeAt = [0.049, 1.02, 0.108];
const lid = (s, tilt) => ellipsoid(0.0325, 0.027, 0.0315).at(...eyeAt).cut(box(0.2, 0.08, 0.2, 0.001).rot(tilt, 0, -0.12).at(eyeAt[0], eyeAt[1] + s, eyeAt[2]), 0.004);
head = head.add(union(lid(-0.0295, 0.1), lid(0.031, 0.05)).mirrorX(), 0.007)
  .cut(sweep([[0, 0.93, 0.158], [0.025, 0.932, 0.15], [0.045, 0.926, 0.13]], { r: [0.005, 0.004, 0.002] }).mirrorX(), 0.01) // mouth line
  .add(ellipsoid(0.028, 0.011, 0.016).at(0, 0.916, 0.137), 0.012)              // lower lip
  .add(ellipsoid(0.018, 0.034, 0.022).rot(0.15, 0.4, -0.12).at(0.128, 1.0, -0.005).cut(ellipsoid(0.01, 0.02, 0.016).rot(0.15, 0.4, -0.12).at(0.142, 1.004, 0.008), 0.008).mirrorX(), 0.012)
  .displace((x, y, z) => 0.0011 * gouges(x, y, z, 17, 3), 0.002);              // faint gouge facets: it is carved
const eyes = sphere(0.0285).at(...eyeAt).mirrorX();

// ---- hair and beard: overlapping tapered locks. Seeded, never Math.random.
const r = rng(11), locks = [], beard = [];
for (let i = 0; i < 15; i++) {
  const a = 0.78 + (i / 14) * (2 * Math.PI - 1.56) + (r() - 0.5) * 0.08, s = Math.sin(a), c = Math.cos(a), len = 0.2 + r() * 0.05, w = 0.03 + r() * 0.008;
  locks.push(sweep([[s * 0.05, 1.18, c * 0.06 - 0.015], [s * 0.125, 1.135, c * 0.145 - 0.012], [s * 0.153, 1.04, c * 0.168 - 0.015], [s * (0.148 + r() * 0.02), 1.13 - len, c * 0.165 - 0.02], [s * 0.18, 1.1 - len, c * 0.19 - 0.02]], { r: [0.02, w, w, w * 0.85, 0.006], flat: 0.62, up: [s, 0, c] }));
}
for (let i = 0; i < 13; i++) {
  const u = (i / 12) * 2 - 1, a = u * 1.25, len = 0.2 - Math.abs(u) * 0.09 + r() * 0.02;
  beard.push(sweep([[Math.sin(a) * 0.09, 0.955 - (1 - Math.abs(u)) * 0.052, Math.cos(a) * 0.1 + 0.028], [Math.sin(a) * 0.105, 0.89, Math.cos(a) * 0.115 + 0.035], [Math.sin(a) * 0.085, 0.93 - len * 0.7, Math.cos(a) * 0.12 + 0.04], [Math.sin(a) * 0.045 + (r() - 0.5) * 0.02, 0.92 - len, Math.cos(a) * 0.09 + 0.055]], { r: [0.014, 0.027, 0.025, 0.006], flat: 0.7, up: [Math.sin(a), 0.2, Math.cos(a)] }));
}
const mous = [0, 1].map((k) => sweep([[0.006, 0.958, 0.165], [0.035, 0.95, 0.158 + k * 0.004], [0.066 + k * 0.01, 0.918 - k * 0.012, 0.13], [0.085, 0.885, 0.112]], { r: [0.009, 0.015, 0.012, 0.004] }).at(0, -k * 0.007, 0).mirrorX());
const strands = (s) => s.displace((x, y, z) => 0.0028 * Math.sin((Math.atan2(x, z - 0.02) * 46) + fbm3(x * 14, y * 9, z * 14, 2, 5) * 5), 0.003);
const hair = strands(smoothUnion(0.012, ellipsoid(0.142, 0.13, 0.15).at(0, 1.06, -0.03).cut(ellipsoid(0.14, 0.17, 0.15).at(0, 0.98, 0.115), 0.03), ...locks));
const beardS = strands(smoothUnion(0.01, ...beard, ...mous));

// ---- draped shoulders: fold depth from an angular wave, stronger toward the hem
const torso = smoothUnion(0.09, ellipsoid(0.235, 0.17, 0.155).at(0, 0.6, -0.01), ellipsoid(0.17, 0.15, 0.12).at(0, 0.46, 0), roundCone([0.17, 0.665, -0.01], [0.19, 0.62, -0.01], 0.075, 0.08).mirrorX())
  .cut(cylinder(0.5, 0.2, 0.001).at(0, 0.3, 0), 0.02)
  .displace((x, y, z) => { const a = Math.atan2(x, z), k = smoothstep(0.76, 0.5, y); return 0.012 * k * Math.sin(a * 11 + y * 9 + fbm3(x * 5, y * 4, z * 5, 2, 2) * 3); }, 0.013);
const collar = torus(0.112, 0.03, 0.026).rot(0.22, 0, 0).at(0, 0.755, 0.005);
const clasp = cylinder(0.036, 0.022, 0.006).rot(Math.PI / 2 - 0.2, 0, 0).at(0, 0.715, 0.142);
const gem = ellipsoid(0.02, 0.02, 0.012).at(0, 0.717, 0.156);

for (const court of ['hearth', 'tide']) await bake({
  out: 'example-bust', name: `example-bust-${court}`,
  pivots: { body: [0, 0, 0], head: { at: [0, 0.8, -0.02], parent: 'body' } },
  anchors: { crown: { at: [0, 1.19, -0.02], pivot: 'head' } },
  parts: [
    { name: 'base', shape: base, material: 'body', res: 0.008, tris: [3600, 1300, 420] },
    { name: 'band', shape: band, material: 'metal', res: 0.006, tris: [1500, 600, 200], ao: 0.08 },
    { name: 'torso', shape: torso, material: 'cloth', res: 0.008, tris: [6500, 1800, 500], paint: (x, y) => smoothstep(0.424, 0.42, y) },
    { name: 'collar', shape: collar, material: 'leather', res: 0.007, tris: [1400, 500, 160] },
    { name: 'clasp', shape: clasp, material: 'metal', res: 0.004, tris: [900, 300, 80] },
    { name: 'gem', shape: gem, material: 'gem', res: 0.003, tris: [500, 160, 48] },
    { name: 'head', shape: head, material: 'face', pivot: 'head', res: 0.0042, tris: [9000, 2400, 600], focus: [{ at: [0, 1.0, 0.15], r: 0.12, w: 6 }] },
    { name: 'eyes', shape: eyes, material: 'eye', pivot: 'head', res: 0.005, tris: [600, 200, 80] },
    { name: 'hair', shape: hair, material: 'hair', pivot: 'head', res: 0.005, tris: [8000, 2200, 550] },
    { name: 'beard', shape: beardS, material: 'hair', pivot: 'head', res: 0.0045, tris: [5000, 1500, 350] },
  ],
});
