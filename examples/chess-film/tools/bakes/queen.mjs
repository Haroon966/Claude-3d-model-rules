// Queen, both courts. Options as in tools/sculpt/bake.mjs, for example: node tools/bakes/queen.mjs --bake=queen-tide --only=head
import { bake, union, sphere, smoothstep } from '../sculpt/index.mjs';
import { buildHead, toPiece, EYE, HEAD_AT, HEAD_SCALE } from './queen-head.mjs';
import { buildBase, buildGown, buildTorso, buildArms, buildSword, buildRegalia, buildHair, joints, gridMesh, joinMesh, tubes, facing, capped } from './queen-body.mjs';

const only = process.argv.find((a) => a.startsWith('--__name='))?.slice(9);
for (const court of ['hearth', 'tide']) {
  const name = `queen-${court}`; if (only && only !== name) continue;
  const tide = court === 'tide', J = joints(tide), H = buildHead({ tide }), B = buildBase(tide), G = buildGown(tide), T = buildTorso(tide, G), A = buildArms(tide), W = buildSword(tide, J, A.grip), skinAll = (T.skinAll = toPiece(H.head).add(T.skin, 0.045)), R = buildRegalia(tide, T), hair = buildHair(tide);
  const eye = (s) => [s * EYE[0] * HEAD_SCALE, HEAD_AT[1] + EYE[1] * HEAD_SCALE, HEAD_AT[2] + EYE[2] * HEAD_SCALE];
  const P3 = (q) => q.map((v, i) => v * HEAD_SCALE + HEAD_AT[i]);
  const lipMesh = joinMesh(H.lipMesh.map((rows) => facing(gridMesh(rows.map((r) => r.map(P3))), () => [0, 0, 1]))), rims = tubes(H.rimLines.map(({ pts, w }) => ({ pts: pts.map(P3), r: (t) => w * HEAD_SCALE * (0.55 + 0.45 * Math.sin(Math.PI * t) ** 0.5), sides: 5 })));
  const parts = [
    { name: 'base', mesh: B.wood, material: 'body', tris: [2050, 640, 190], ao: 0.1, crease: 42 },
    { name: 'band', mesh: B.band, material: 'metal', tris: [360, 160, 60], ao: 0.05, crease: 35 },
    { name: 'felt', mesh: B.felt, shape: B.solid, res: 1e-5, material: 'felt', tris: [320, 80, 30], ao: 0 },
    { name: 'bandBeads', shape: B.beads.shape, mesh: B.beads.mesh, material: 'metal', tris: [420, 200, 40], ao: 0 },
    { name: 'gown', shape: G.over, material: 'body', res: 0.0055, tris: [tide ? 3900 : 3300, 1300, 360], lipschitz: 2.2 },
    { name: 'kirtle', shape: G.kirtle, mesh: G.kirtleMesh, material: 'enamel', res: 0.003, tris: [tide ? 1400 : 1150, 420, 60], edge: 0.012, ao: 0.06 },
    ...(G.studs ? [{ name: 'studs', shape: G.studs.shape, mesh: G.studs.mesh, material: 'metal', tris: [460, 160, 24], ao: 0 }] : []),
    { name: 'gownTrim', mesh: G.trim, material: 'metal', tris: [1300, 520, 100], ao: 0.06, crease: 50 },
    { name: 'gownCords', mesh: G.cords, material: 'metal', tris: [520, 240, 50], ao: 0.05 },
    { name: 'bodice', shape: T.bodice, material: 'body', pivot: 'torso', res: 0.0042, tris: [1300, 370, 120], ao: 0.08, edge: 0.01 },
    { name: 'stomacher', shape: T.stom, material: 'enamel', pivot: 'torso', res: 0.0035, tris: [260, 70, 20], ao: 0.05 },
    { name: 'bodiceTrim', shape: T.metal, material: 'metal', pivot: 'torso', res: 0.0026, tris: [700, 160, 30], ao: 0.04 },
    { name: 'torsoCords', mesh: T.cords, material: 'metal', pivot: 'torso', tris: [880, 360, 90], ao: 0.03 },
    { name: 'pearls', shape: T.pearls.shape, mesh: T.pearls.mesh, material: 'metal', pivot: 'torso', tris: [520, 170, 30], ao: 0 },
    { name: 'medalGem', shape: T.gem, material: 'gem', pivot: 'torso', res: 0.002, tris: [90, 30, 12], ao: 0 },
    { name: 'sleeveR', shape: A.sleeveR, material: 'body', pivot: 'armR', res: 0.0036, tris: [900, 280, tide ? 145 : 110], ao: 0.08, edge: 0.01, lipschitz: 2 },
    { name: 'sleeveL', shape: A.sleeveL, material: 'body', pivot: 'armL', res: 0.0036, tris: [900, 280, tide ? 145 : 110], ao: 0.08, edge: 0.01, lipschitz: 2 },
    { name: 'cuffR', mesh: A.cuffR, material: 'metal', pivot: 'foreR', tris: [440, 100, 24], ao: 0.03, lipschitz: 2 },
    { name: 'cuffL', mesh: A.cuffL, material: 'metal', pivot: 'foreL', tris: [440, 100, 24], ao: 0.03, lipschitz: 2 },
    ...(tide ? [] : ['R', 'L'].map((S) => ({ name: `lining${S}`, shape: A[`lining${S}`], material: 'enamel', pivot: `arm${S}`, res: 0.005, tris: [220, 80, 30], ao: 0.04 }))),
    { name: 'handR', shape: A.handR, material: 'face', pivot: 'handR', res: 0.0021, tris: [680, 180, 45], ao: 0.03, edge: 0.004 },
    { name: 'handL', shape: A.handL, material: 'face', pivot: 'handL', res: 0.0021, tris: [780, 200, 45], ao: 0.03, edge: 0.004 },
    { name: 'hilt', shape: W.hilt, material: 'metal', pivot: 'weapon', res: 0.0022, tris: [tide ? 420 : 160, 90, 30], ao: 0.03, occlude: false },
    { name: 'bars', mesh: W.bars, material: 'metal', pivot: 'weapon', tris: [660, 170, 24], ao: 0 },
    { name: 'grip', shape: W.grip, material: 'hair', pivot: 'weapon', res: 0.0022, tris: [100, 24, 16], ao: 0.02, occlude: false },
    { name: 'blade', mesh: W.blade, material: tide ? 'metalDark' : 'silver', pivot: 'weapon', tris: [360, 90, 28], ao: 0, crease: 24 },
    { name: 'crown', shape: R.crown, material: 'metal', pivot: 'head', res: 0.0026, tris: [tide ? 1900 : 1450, 740, 160], ao: 0.04, edge: 0.007 },
    { name: 'earrings', mesh: R.ears, material: 'metal', pivot: 'head', tris: [260, 80, 20], ao: 0 },
    ...(R.finial ? [{ name: 'finial', mesh: capped(R.finial), material: 'metal', pivot: 'head', tris: [400, 130, 56], ao: 0.02, crease: 40 }] : []),
    { name: 'crownGems', shape: R.gems, material: 'gem', pivot: 'head', res: 0.0018, tris: [tide ? 140 : 300, 60, 12], ao: 0 },
    ...(R.cap ? [{ name: 'crownCap', shape: R.cap, material: 'enamel', pivot: 'head', res: 0.004, tris: [480, 130, 40], ao: 0.05 }] : []),
    { name: 'collar', shape: R.collar, material: 'enamel', pivot: 'torso', res: 0.0036, tris: [tide ? 900 : 760, 300, 100], ao: 0.08, lipschitz: 2.4 },
    { name: 'collarWire', mesh: R.wires, material: 'metal', pivot: 'torso', tris: [1000, 280, 60], ao: 0.04 },
    { name: 'necklace', shape: R.necklace.shape, mesh: R.necklace.mesh, material: 'metal', pivot: 'torso', tris: [580, 100, 20], ao: 0 },
    ...(T.pendant ? [{ name: 'pendant', shape: T.pendant, material: 'gem', pivot: 'torso', res: 0.0018, tris: [90, 24, 10], ao: 0 }] : []),
    { name: 'head', shape: skinAll, material: 'face', pivot: 'head', res: 0.0025, tris: [5900, 1150, 260], focus: [{ at: [0, 1.42, 0.12], r: 0.1, w: 8 }, { at: eye(1), r: 0.04, w: 26 }, { at: eye(-1), r: 0.04, w: 26 }, { at: [0, 1.391, 0.11], r: 0.035, w: 18 }], ao: 0.045, edge: 0.009 },
    { name: 'lips', mesh: lipMesh, material: 'enamel', pivot: 'head', tris: [480, 110, 48], ao: 0.02 },
    { name: 'rims', mesh: rims, material: 'face', pivot: 'head', tris: [640, 90, 20], ao: 0.02 },
    { name: 'brows', shape: toPiece(H.browHair), material: 'hair', pivot: 'head', res: 0.0016, tris: [240, 60, 20], ao: 0.03 },
    { name: 'lashes', shape: toPiece(H.lashes), material: 'felt', pivot: 'head', res: 0.0014, tris: [300, 60, 20], ao: 0 },
    { name: 'hair', shape: hair, material: 'hair', pivot: 'head', res: 0.0028, tris: [tide ? 3850 : 2900, 960, 240], ao: 0.05, edge: 0.007 },
  ];
  for (const p of parts) p.tris = [p.tris[0], Math.round(p.tris[1] * (p.name === 'base' ? 1 : 0.765)), p.tris[2]]; // fit the budget in CONTRACT.md with eyes and lids added
  await bake({
    out: 'queen', name, parts,
    pivots: {
      spin: { at: [0, 0, 0], parent: 'motion' }, body: { at: [0, 0, 0], parent: 'spin' }, train: { at: [0, 0.8, -0.05], parent: 'body' }, hips: { at: [0, 0.6, 0], parent: 'body' }, torso: { at: [0, 0.97, 0], parent: 'hips' }, head: { at: [0, 1.318, -0.014], parent: 'torso' },
      armR: { at: J.shR, parent: 'torso' }, foreR: { at: J.elR, parent: 'armR' }, handR: { at: J.wrR, parent: 'foreR' }, weapon: { at: A.grip, parent: 'handR' },
      armL: { at: J.shL, parent: 'torso' }, foreL: { at: J.elL, parent: 'armL' }, handL: { at: J.wrL, parent: 'foreL' },
      lids: { at: eye(0), parent: 'head' }, eyeR: { at: eye(-1), parent: 'head' }, eyeL: { at: eye(1), parent: 'head' },
    },
  });
}
