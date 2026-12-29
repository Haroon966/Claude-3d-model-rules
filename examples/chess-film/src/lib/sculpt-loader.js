// Loads .vcm files made by tools/sculpt/bake.mjs. Results are cached and shared by every piece.
import * as THREE from 'three';

const cache = new Map();
const pad4 = (n) => (n + 3) & ~3;

/** One LOD file -> { header, geometries: { partName: BufferGeometry } }. Geometry is in pivot space. */
export function loadVcm(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return parseVcm(await r.arrayBuffer());
  }).catch((e) => { cache.delete(url); throw e; }));
  return cache.get(url);
}

export function parseVcm(ab) {
  const dv = new DataView(ab);
  if (dv.getUint32(0, false) !== 0x56434d31) throw new Error('not a VCM1 file');
  const jl = dv.getUint32(4, true), header = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 8, jl))), base = 8 + pad4(jl), geometries = {};
  for (const r of header.parts) {
    const n = r.verts, q = new Uint16Array(ab, base + r.pos, n * 4), o = new Int16Array(ab, base + r.nrm, n * 2), p = new Float32Array(n * 3), N = new Int16Array(n * 4), at = header.pivots[r.pivot].at;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) p[i * 3 + k] = r.min[k] + q[i * 4 + k] / 65535 * r.size[k] - at[k];
      let a = o[i * 2] / 32767, b = o[i * 2 + 1] / 32767; const z = 1 - Math.abs(a) - Math.abs(b);
      if (z < 0) { const c = a; a = (1 - Math.abs(b)) * (a < 0 ? -1 : 1); b = (1 - Math.abs(c)) * (b < 0 ? -1 : 1); }
      const l = 32767 / Math.hypot(a, b, z); N[i * 4] = a * l; N[i * 4 + 1] = b * l; N[i * 4 + 2] = z * l;
    }
    const g = new THREE.BufferGeometry(); g.name = `${header.name}/${r.name}`;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    // Int16 normals are padded to 4 components for alignment, so they are read through a stride of 4
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(N, 4), 3, 0, true));
    g.setAttribute('bake', new THREE.BufferAttribute(new Uint8Array(ab, base + r.bake, n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(r.wide ? new Uint32Array(ab, base + r.idx, r.count) : new Uint16Array(ab, base + r.idx, r.count), 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); geometries[r.name] = g;
  }
  return { header, geometries };
}
