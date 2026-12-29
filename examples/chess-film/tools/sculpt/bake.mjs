// bake({ out, name, parts, lods }): sculpt -> LOD meshes -> assets/<out>/<name>.lodN.vcm
// Command line for any bake script:
//   node tools/bakes/king.mjs                 bake everything
//   node tools/bakes/king.mjs --fast          coarse grid for quick looks
//   node tools/bakes/king.mjs --only=head,hand   rebake some parts, keep the rest from the files on disk
//   node tools/bakes/king.mjs --bake=king-tide   run one bake() call of the script
//   --jobs=2                                  parallel part processes (default 3)
import { mkdirSync, writeFileSync, readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { fork } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { surfaceNets, dropCrumbs, simplify, project, normals, bakeSurface } from './mesh.mjs';
import { union } from './sdf.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const a = process.argv.find((v) => v === `--${k}` || v.startsWith(`--${k}=`)); return a ? (a.includes('=') ? a.slice(a.indexOf('=') + 1) : true) : d; };

/**
 * parts: [{
 *   name        unique mesh name
 *   shape       Shape in piece space (base centre at the origin)
 *   mesh        alternative to shape: { p, idx } raw triangles (or a three BufferGeometry)
 *   material    role name, see src/materials.js courtMaterials()
 *   pivot       name of the pivot this mesh hangs on (default 'body')
 *   res         cell size in units (0.004 face, 0.007 body, 0.01 plain forms)
 *   tris        [lod0, lod1, lod2] triangle targets
 *   paint       (x,y,z,nx,ny,nz) => 0..1 mask for the material's second colour
 *   crease      degrees; split normals on hard edges (leave out for smooth forms)
 *   focus       [{ at:[x,y,z], r, w }] keep w times more triangles near a point
 *   ao, edge    occlusion reach and edge-wear radius in units
 * }]
 * pivots: { body: [0,0,0], head: { at: [x,y,z], parent: 'body' } } positions in piece space
 * anchors: { hand: { at, pivot } } named points for props, also in piece space
 */
export async function bake({ out, name, parts, pivots = { body: [0, 0, 0] }, anchors = {}, meta = {} }) {
  const childFor = arg('__name'); if (childFor && childFor !== name) return;
  if (!childFor && arg('bake') && arg('bake') !== name) return;
  const names = new Set(); for (const p of parts) { if (names.has(p.name)) throw new Error(`duplicate part ${p.name}`); names.add(p.name); }
  if (childFor) { const p = parts.find((q) => q.name === arg('__part')); writeFileSync(arg('__to'), encodeParts(bakePart(p, parts))); return; }
  const t0 = Date.now(), dir = join(ROOT, 'assets', out), only = arg('only') ? String(arg('only')).split(',') : null, file = (l) => join(dir, `${name}.lod${l}.vcm`);
  mkdirSync(dir, { recursive: true });
  const old = {}; if (only) for (let l = 0; l < 3; l++) { if (!existsSync(file(l))) throw new Error('--only needs a full bake first'); for (const [k, v] of Object.entries(decode(readFileSync(file(l))))) (old[k] ??= [])[l] = v; }
  const todo = parts.filter((p) => !only || only.includes(p.name)), tmp = mkdtempSync(join(tmpdir(), 'vcm-')), done = {};
  let next = 0; const script = process.argv[1];
  try {
    await Promise.all(Array.from({ length: Math.min(+arg('jobs', 3), todo.length) }, async () => {
      while (next < todo.length) {
        const p = todo[next++], to = join(tmp, `${p.name.replace(/\W/g, '_')}.bin`);
        await new Promise((ok, bad) => fork(script, [`--__name=${name}`, `--__part=${p.name}`, `--__to=${to}`, ...(arg('fast') ? ['--fast'] : [])]).on('exit', (c) => (c ? bad(new Error(`part ${p.name} failed`)) : ok())));
        done[p.name] = decode(readFileSync(to));
      }
    }));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  const P = Object.fromEntries(Object.entries(pivots).map(([k, v]) => [k, Array.isArray(v) ? { at: v, parent: null } : { parent: null, ...v }]));
  if (!P.body) P.body = { at: [0, 0, 0], parent: null };
  const report = [];
  for (let l = 0; l < 3; l++) {
    const rows = parts.map((p) => { const pv = p.pivot ?? 'body'; if (!P[pv]) throw new Error(`part ${p.name}: unknown pivot ${pv}`); const d = done[p.name] ? done[p.name][`lod${l}`] : old[p.name]?.[l]; if (!d) throw new Error(`part ${p.name} is not in the old files: bake it too`); return { ...d, name: p.name, material: p.material ?? 'body', pivot: pv }; });
    const buf = encode(rows, { name, lod: l, pivots: P, anchors, meta }); writeFileSync(file(l), buf);
    report.push(`lod${l}: ${rows.reduce((a, r) => a + r.idx.length / 3, 0)} tris, ${(buf.length / 1024).toFixed(0)} KB`);
  }
  console.log(`${name}  ${report.join('  |  ')}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}

function bakePart(p, parts) {
  const t0 = Date.now(), fast = arg('fast'); let { shape, mesh } = p, m; const res = (p.res ?? 0.008) * (fast ? 1.8 : 1), tris = p.tris ?? [6000, 1800, 600];
  if (mesh?.attributes) { const g = mesh, n = g.attributes.position.count; mesh = { p: Float64Array.from(g.attributes.position.array), idx: g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i) }; mesh = weld(mesh); }
  m = mesh ?? dropCrumbs(surfaceNets(shape, { res, lipschitz: p.lipschitz ?? 1.6 }), p.crumbs ?? 60);
  if (!m.idx.length) throw new Error(`part ${p.name} produced no surface`);
  const raw = m.idx.length / 3, occ = p.ao === 0 ? null : union(...parts.filter((q) => q.shape && q.occlude !== false).map((q) => q.shape));
  const weight = p.focus && ((x, y, z) => { let w = 1; for (const f of p.focus) { const d = Math.hypot(x - f.at[0], y - f.at[1], z - f.at[2]) / f.r; if (d < 1) w = Math.max(w, 1 + (f.w - 1) * (1 - d * d)); } return w; });
  const o = {};
  for (let l = 0; l < 3; l++) {
    m = simplify(m, tris[l], weight); let q = { p: Float64Array.from(m.p), idx: m.idx };
    if (shape) project(q, shape, res * 0.6, 1);
    q = normals(q, shape, res * 0.6, p.crease ?? 0);
    o[`lod${l}`] = { p: q.p, n: q.n, idx: q.idx, bake: bakeSurface(q, shape, { occluder: occ, ao: p.ao ?? 0.18, edge: p.edge ?? 0.018, paint: p.paint }) };
  }
  console.log(`  ${p.name}: ${raw} -> ${[0, 1, 2].map((l) => o[`lod${l}`].idx.length / 3).join(' / ')} tris, ${Date.now() - t0} ms`);
  return o;
}
function weld(m) { const k = new Map(), p = [], id = new Uint32Array(m.p.length / 3); for (let i = 0; i < id.length; i++) { const q = [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]], s = q.map((v) => Math.round(v * 1e5)).join(); if (!k.has(s)) { k.set(s, p.length / 3); p.push(...q); } id[i] = k.get(s); } const idx = []; for (let i = 0; i < m.idx.length; i += 3) { const a = id[m.idx[i]], b = id[m.idx[i + 1]], c = id[m.idx[i + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); } return { p: Float64Array.from(p), idx: Uint32Array.from(idx) }; }

// ---- VCM1 file: 'VCM1', u32 JSON length, JSON, padding to 4, then per part:
// position u16x3 + pad (bounds in JSON), octahedral normal i16x2, bake u8x4, index u16 or u32.
const pad4 = (n) => (n + 3) & ~3, oct = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = y / s; if (z < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)]; return [Math.round(a * 32767), Math.round(b * 32767)]; };
function encode(rows, head) {
  const bufs = []; let off = 0; const add = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), at = off; bufs.push(b, Buffer.alloc(pad4(b.length) - b.length)); off += pad4(b.length); return at; };
  const parts = rows.map((r) => {
    const n = r.p.length / 3, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < r.p.length; i++) { mn[i % 3] = Math.min(mn[i % 3], r.p[i]); mx[i % 3] = Math.max(mx[i % 3], r.p[i]); }
    const P = new Uint16Array(n * 4), N = new Int16Array(n * 2), size = mx.map((v, i) => v - mn[i] || 1e-6); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) P[i * 4 + k] = Math.round((r.p[i * 3 + k] - mn[k]) / size[k] * 65535); const o = oct(r.n[i * 3], r.n[i * 3 + 1], r.n[i * 3 + 2]); N[i * 2] = o[0]; N[i * 2 + 1] = o[1]; }
    const wide = n > 65535, I = wide ? Uint32Array.from(r.idx) : Uint16Array.from(r.idx);
    return { name: r.name, material: r.material, pivot: r.pivot, min: mn, size, verts: n, count: r.idx.length, wide, pos: add(P), nrm: add(N), bake: add(r.bake), idx: add(I) };
  });
  const j = Buffer.from(JSON.stringify({ ...head, parts })), h = Buffer.alloc(8); h.write('VCM1'); h.writeUInt32LE(j.length, 4); return Buffer.concat([h, j, Buffer.alloc(pad4(j.length) - j.length), ...bufs]);
}
const encodeParts = (o) => encode(Object.entries(o).map(([k, v]) => ({ ...v, name: k })), {});
export function decode(buf) {
  const jl = buf.readUInt32LE(4), h = JSON.parse(buf.subarray(8, 8 + jl)), base = 8 + pad4(jl), o = {}, ab = (at, n, T) => new T(new Uint8Array(buf.subarray(base + at, base + at + n * T.BYTES_PER_ELEMENT)).buffer);
  for (const r of h.parts) { const P = ab(r.pos, r.verts * 4, Uint16Array), N = ab(r.nrm, r.verts * 2, Int16Array), p = new Float64Array(r.verts * 3), n = new Float32Array(r.verts * 3); for (let i = 0; i < r.verts; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = r.min[k] + P[i * 4 + k] / 65535 * r.size[k]; let a = N[i * 2] / 32767, b = N[i * 2 + 1] / 32767, z = 1 - Math.abs(a) - Math.abs(b); if (z < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)]; const l = Math.hypot(a, b, z); n[i * 3] = a / l; n[i * 3 + 1] = b / l; n[i * 3 + 2] = z / l; } o[r.name] = { p, n, idx: ab(r.idx, r.count, r.wide ? Uint32Array : Uint16Array), bake: ab(r.bake, r.verts * 4, Uint8Array) }; }
  return o;
}
