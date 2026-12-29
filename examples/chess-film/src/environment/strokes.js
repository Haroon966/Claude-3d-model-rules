// Pen-drawn shapes for inlays: a stroke is widest where it runs vertically, like a broad nib.
// Letters are drawn here from centre lines, so no font file is involved. Cap height 1, x centred on 0.
const cat = (p, q, r, s, t) => { const a = t * t, b = a * t; return [0, 1].map((k) => 0.5 * (2 * q[k] + (r[k] - p[k]) * t + (2 * p[k] - 5 * q[k] + 4 * r[k] - s[k]) * a + (3 * q[k] - p[k] - 3 * r[k] + s[k]) * b)); };
export function curve(pts, n = 5) { const o = []; for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < n; j++) o.push(cat(pts[Math.max(0, k - 1)], pts[k], pts[k + 1], pts[Math.min(pts.length - 1, k + 2)], j / n)); o.push(pts[pts.length - 1]); return o; }
/** Centre line -> closed outline. thick for vertical runs, thin for horizontal ones. taper narrows both ends. */
export function stroke(pts, thick = 0.16, thin = 0.06, taper = 0) {
  const L = [], R = [], n = pts.length; for (let k = 0; k < n; k++) { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1, w = (thin + (thick - thin) * Math.abs(y / l) ** 1.3) / 2 * (taper ? Math.max(0.12, Math.min(1, Math.min(k, n - 1 - k) / (n * taper))) : 1); L.push([pts[k][0] - y / l * w, pts[k][1] + x / l * w]); R.push([pts[k][0] + y / l * w, pts[k][1] - x / l * w]); }
  return [...R, ...L.reverse()];
}
const S = (x, y, w = 0.3) => stroke([[x - w / 2, y], [x + w / 2, y]], 0.05, 0.05), stem = (x, y0 = 0, y1 = 1, w = 0.16) => stroke([[x, y0], [x, y1]], w, w), bar = (x0, x1, y, w = 0.06) => stroke([[x0, y], [x1, y]], w, w), C = (...p) => stroke(curve(p)), T = 0.025;
const arc = (cx, cy, rx, ry, a0, a1, n = 9) => stroke(Array.from({ length: n + 1 }, (_, k) => { const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; }));
export const GLYPHS = {
  A: [stroke([[-0.36, 0], [0, 1]], 0.07, 0.07), stroke([[0, 1], [0.36, 0]], 0.17, 0.17), bar(-0.24, 0.24, 0.33), S(-0.36, T, 0.24), S(0.36, T, 0.3)],
  B: [stem(-0.2), S(-0.22, T, 0.26), S(-0.22, 1 - T, 0.26), arc(-0.12, 0.755, 0.3, 0.215, -90, 90), arc(-0.12, 0.275, 0.38, 0.245, -90, 90)],
  C: [arc(0.06, 0.5, 0.36, 0.47, 48, 312, 16), stem(0.32, 0.72, 0.95, 0.06), stem(0.32, 0.05, 0.26, 0.06)],
  D: [stem(-0.24), S(-0.26, T, 0.26), S(-0.26, 1 - T, 0.26), arc(-0.14, 0.5, 0.46, 0.47, -90, 90, 12)],
  E: [stem(-0.18), S(-0.22, T, 0.26), S(-0.22, 1 - T, 0.26), bar(-0.12, 0.3, 1 - T), bar(-0.12, 0.16, 0.52), bar(-0.12, 0.34, T), stem(0.28, 0.78, 1, 0.06), stem(0.32, 0, 0.24, 0.06), stem(0.16, 0.42, 0.62, 0.05)],
  F: [stem(-0.16), S(-0.16, T, 0.34), S(-0.2, 1 - T, 0.26), bar(-0.1, 0.32, 1 - T), bar(-0.1, 0.18, 0.5), stem(0.3, 0.76, 1, 0.06), stem(0.18, 0.4, 0.6, 0.05)],
  G: [arc(0.02, 0.5, 0.36, 0.47, 48, 300, 16), stem(0.28, 0.74, 0.95, 0.06), stem(0.27, 0.04, 0.42, 0.14), S(0.27, 0.43, 0.3)],
  H: [stem(-0.26), stem(0.26), bar(-0.2, 0.2, 0.51), S(-0.26, T), S(-0.26, 1 - T), S(0.26, T), S(0.26, 1 - T)],
  1: [stem(0.02), S(0.02, T, 0.4), stroke([[-0.18, 0.8], [0.0, 0.96]], 0.07, 0.07)],
  2: [C([-0.24, 0.72], [-0.16, 0.92], [0.04, 0.97], [0.22, 0.86], [0.23, 0.68], [0.08, 0.45], [-0.12, 0.24], [-0.26, 0.05]), bar(-0.27, 0.28, 0.045, 0.09), stem(0.27, 0.02, 0.2, 0.05)],
  3: [arc(-0.02, 0.745, 0.23, 0.225, 150, -90, 11), arc(-0.03, 0.27, 0.28, 0.245, 90, -150, 12)],
  4: [stem(0.1), stroke([[0.08, 0.98], [-0.3, 0.3]], 0.07, 0.06), bar(-0.32, 0.3, 0.28), S(0.1, T, 0.3)],
  5: [stem(-0.19, 0.5, 0.97, 0.06), bar(-0.2, 0.24, 0.95, 0.09), arc(-0.04, 0.3, 0.28, 0.27, 130, -150, 13)],
  6: [arc(0, 0.28, 0.24, 0.25, 0, 360, 18), C([-0.23, 0.32], [-0.2, 0.62], [-0.03, 0.88], [0.2, 0.97])],
  7: [bar(-0.26, 0.28, 0.955, 0.09), stem(-0.25, 0.8, 0.98, 0.05), C([0.26, 0.93], [0.1, 0.6], [-0.02, 0.3], [-0.05, 0])],
  8: [arc(0, 0.755, 0.19, 0.205, 0, 360, 16), arc(0, 0.27, 0.24, 0.235, 0, 360, 18)],
};
const flameLine = [[0, 0], [-0.3, 0.16], [-0.3, 0.42], [-0.08, 0.62], [-0.02, 1]], flameR = [[0, 0], [0.32, 0.18], [0.3, 0.46], [0.16, 0.62], [0.18, 0.78]];
export const FLAME = [stroke(curve(flameLine), 0.13, 0.08, 0.3), stroke(curve(flameR), 0.13, 0.08, 0.3), stroke(curve([[0, 0.06], [-0.08, 0.26], [0.05, 0.4], [0.02, 0.58]]), 0.1, 0.06, 0.4)];
export const WAVES = [0, 1, 2].map((r) => stroke(Array.from({ length: 33 }, (_, k) => [-0.8 + k * 0.05, 0.2 + r * 0.3 + 0.1 * Math.sin(k * 0.05 * 4 * Math.PI / 1.6 * 2 + r * 0.9)]), 0.09, 0.09, 0.25));
