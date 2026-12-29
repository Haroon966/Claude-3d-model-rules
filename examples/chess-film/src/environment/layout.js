// The set, assembled. Shared by the page and by tools/bakes/environment-light.mjs, so both see the same vertices.
import * as THREE from 'three';
import { Kit, sheet, box, lathe } from './kit.js';
import * as P from './props.js';
import * as R from './room.js';

export { TABLE, ROOM, WINDOW } from './room.js';
/** Chart atlas regions, [u0, v0, u1, v1]. The images are made by tools/bakes/environment-charts.mjs. */
export const ATLAS = { sea: [0, 0.375, 1, 1], card: [0, 0, 0.375, 0.375], pageL: [0.375, 0, 0.65625, 0.375], pageR: [0.65625, 0, 0.9375, 0.375] };

const LAMP_FOOT = [12.9, -0.5, -6.9], HEAD = [-1.1, 10.4, 4.4];
/** Lights. Intensities are candela for points and spots, radiance for the sky. The bake and the page use the same numbers. */
export const LIGHTS = {
  lamp: { at: [LAMP_FOOT[0] + HEAD[0], LAMP_FOOT[1] + HEAD[1] - 0.1, LAMP_FOOT[2] + HEAD[2]], target: [0.6, -0.5, -0.2], color: 0xffcf9c, power: 900, angle: 1.3, penumbra: 0.34, radius: 0.55 },
  sky: { color: 0x9fbdf0, radiance: 9 },                         // seen through the window
  window: { dir: [-0.82, 0.44, 0.13], color: 0xc2d2ec, power: 2.4 }, // the same light, as a directional for the figures
  points: [
    { at: [LAMP_FOOT[0] + HEAD[0], LAMP_FOOT[1] + HEAD[1] + 1.2, LAMP_FOOT[2] + HEAD[2]], color: 0xffbe7e, power: 170, radius: 1.6 }, // glow through the opal shade
    { at: [28.6, -11.4, 3], color: 0xff7a30, power: 900, radius: 1.8 },      // hearth fire
  ],
};

/** -> { geometries, points }. low halves the segments and leaves out far detail. */
export function buildSet({ low = false } = {}) {
  const K = new Kit({ seed: 11, edge: low ? 9 : 5, low }), top = R.TABLE.top, points = [...LIGHTS.points], candle = (at, h, c, seed, power = 7) => K.group(at, [0, seed, 0], (k) => { const f = P.candlestick(k, h, c, seed); points.push({ at: [at[0], at[1] + f[1] + 0.12, at[2]], color: 0xffb066, power, radius: 0.14 }); });
  K.skipTiny = low; R.workbench(K); K.coarse(true); R.shell(K); R.windowBay(K); R.bookcase(K); R.hearth(K); R.frontWall(K); R.loose(K); K.coarse(false);
  const f = R.ROOM.floor; points.push({ at: [27.65, f + 13.9 + 5.4, -4], color: 0xffb066, power: 40, radius: 0.15 }, { at: [27.65, f + 13.9 + 4.7, 10.2], color: 0xffb066, power: 40, radius: 0.15 }, { at: [9, f + 16.7, 31.6], color: 0xffb066, power: 110, radius: 0.2 }, { at: [-2.2, 7.2, -24.6], color: 0xffb066, power: 26, radius: 0.2 }, { at: [20.2, 6.9, -25.6], color: 0xffb066, power: 120, radius: 0.25 });
  const on = (x, z, ry, fn, y = 0) => K.group([x, top + y, z], [0, ry, 0], fn);

  // Workbench. Nothing stands inside |x|, |z| < 5; tall things keep to the back corners.
  on(LAMP_FOOT[0], LAMP_FOOT[2], 0, (k) => P.studentLamp(k, HEAD));
  on(-12.0, -6.3, 0.35, (k) => P.globe(k, 2.35, [0, 0, 1, 1]));
  // sea chart, half under a brass weight, dividers standing over it
  const cw = 8.6, ch = 5.9; K.group([-9.6, top, 1.6], [0, 0.52, 0], (k) => {
    const curl = (u, v) => { const e = (q, w, h, p) => h * Math.max(0, 1 - q / w) ** p; return 0.02 + e(u * cw, 1.6, 0.075, 2.2) * (0.6 + 0.4 * v) + e((1 - v) * ch, 1.1, 0.05, 2) + 0.025 * Math.sin(u * 7 + v * 3) ** 2 * Math.max(0, 1 - u * 1.4) + e(Math.hypot((1 - u) * cw, v * ch), 1.2, 0.2, 2); };
    k.add('chart', sheet(low ? 12 : 26, low ? 9 : 17, (u, v) => [(u - 0.5) * cw, curl(u, v), (0.5 - v) * ch], { thick: 0.014, uv: (u, v) => [ATLAS.sea[0] + u, ATLAS.sea[1] + v * 0.625] }), { edge: 0, occlude: false });
    k.group([-1.5, 0.03, 1.75], [0, 0.4, 0], () => P.weight(k)); k.group([1.35, 0.035, -1.2], [0, -2.0, 0], () => P.dividers(k)); k.group([0.4, 0.04, 2.15], [0, 0.06, 0], () => P.rule(k, 6.2));
  });
  on(-10.6, 7.3, 0.62, (k) => k.group([0, 0.86, 0], [0, 0, 0.0], () => { k.group([-3.4, 0, 0], [0, 0, 0], () => P.telescope(k, 0.98)); for (const x of [-1.9, 1.1]) { k.add('wood', box(0.34, 0.5, 1.5, 0.06, 0.5), { at: [x, -0.6, 0], tint: P.tintTo(0x44261a, 0x7a5638), grain: 'z' }); for (const s of [-1, 1]) k.add('wood', box(0.3, 0.5, 0.26, 0.05, 0.5), { at: [x, -0.24, s * 0.56], rot: [s * 0.5, 0, 0], tint: P.tintTo(0x44261a, 0x7a5638) }); } }));
  // books, ink and light along the back
  P.layBook(K, [-5.4, top, -7.35], 0.08, 3.3, 4.5, 0.95, { color: 0x2c3b2c }); P.layBook(K, [-5.25, top + 0.95, -7.3], -0.12, 3.0, 4.1, 0.75, { color: 0x5a2018, bands: 5 }); P.layBook(K, [-5.45, top + 1.7, -7.4], 0.2, 2.7, 3.7, 0.55, { color: 0x24364a, bands: 3, label: 0x5a1a14 });
  candle([8.3, top, -8.0], 1.7, 1.5, 2); on(-8.2, -8.1, 2.5, (k) => P.inkwell(k));
  for (const [x, z, y, ry, L, r, c, t] of [[1.9, -8.1, 0.62, 0.05, 7.6, 0.6, 0x5a1512, 1], [2.4, -6.75, 0.55, -0.03, 6.6, 0.53, 0x1f3548, 0.9], [1.9, -7.5, 1.56, 0.02, 7.0, 0.5, 0, 0.8]]) on(x, z, ry, (k) => P.roll(k, L, r, { ribbon: c, tint: t }), y);
  on(9.6, -5.6, 0.4, (k) => P.hourglass(k, 2.9));
  // right side: open book, cup, sextant, compass
  on(10.3, 0.4, -1.22, (k) => P.openBook(k, ATLAS.pageL, ATLAS.pageR)); on(8.3, 6.3, 2.6, (k) => P.sextant(k)); on(12.7, 6.9, -0.5, (k) => P.boxCompass(k, ATLAS.card)); on(7.1, -5.9, 0.6, (k) => P.cup(k));
  // front edge: small tools only, low enough to look over
  on(-3.2, 7.5, 0.35, (k) => P.magnifier(k)); on(2.2, 7.3, 0.14, (k) => P.pencil(k, 2.7)); on(2.9, 8.0, -0.22, (k) => P.pencil(k, 2.0, 0x24364a)); on(-6.4, 6.4, -0.3, (k) => P.weight(k));
  return { geometries: K.build(), points };
}
