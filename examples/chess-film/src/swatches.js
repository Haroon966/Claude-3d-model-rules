// Preview helper: every material on a turned knob. preview.html?module=src/swatches.js  (opts={"set":"hearth"|"tide"|"board"|"workshop"})
import * as THREE from 'three';
import { MATERIALS, material } from './materials.js';

const SETS = { hearth: ['maple', 'ruby'], tide: ['bogOak', 'aquamarine'], board: ['eyeDark', 'felt'], workshop: ['oakTable', 'glass'] };
export async function createSwatches({ quality = 'high', set, cols = 7 } = {}) {
  const all = Object.keys(MATERIALS), [a, b] = SETS[set] ?? [all[0], all[all.length - 1]], names = all.slice(all.indexOf(a), all.indexOf(b) + 1), root = new THREE.Group();
  const knob = new THREE.LatheGeometry(new THREE.SplineCurve([[0, 0.02], [0.24, 0.02], [0.29, 0.05], [0.25, 0.1], [0.14, 0.17], [0.16, 0.24], [0.28, 0.36], [0.32, 0.52], [0.24, 0.7], [0.1, 0.79], [0, 0.8]].map((p) => new THREE.Vector2(...p))).getPoints(90), 72);
  names.forEach((n, i) => { const m = new THREE.Mesh(knob, material(n, { quality })); m.name = n; m.castShadow = m.receiveShadow = true; m.position.set((i % cols - (Math.min(cols, names.length) - 1) / 2) * 0.8, 0, (Math.floor(i / cols)) * 0.9); root.add(m); });
  return { root, names };
}
