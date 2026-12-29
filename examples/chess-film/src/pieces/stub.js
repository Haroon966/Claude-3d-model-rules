// Temporary turned stand-in with the right height, base and materials. A piece file stops using it once it is sculpted.
import * as THREE from 'three';
import { createRig, definePiece } from './rig.js';
import { HEIGHTS } from '../constants.js';

export async function createStub(type, opts) {
  const rig = await createRig({ ...opts, type }), h = HEIGHTS[type], base = [[0, 0], [0.33, 0], [0.345, 0.015], [0.345, 0.05], [0.33, 0.07], [0.3, 0.08], [0.29, 0.1], [0.3, 0.13], [0.27, 0.17], [0.19, 0.22]];
  const neck = h * 0.62, body = [...base, [0.14, h * 0.32], [0.115, h * 0.46], [0.13, neck - 0.04], [0.2, neck], [0.2, neck + 0.025], [0.12, neck + 0.05]], top = h - neck - 0.05, r = type === 'rook' ? 0.24 : 0.17;
  const head = type === 'rook' ? [[0.12, 0], [r, 0.05], [r, top], [r - 0.06, top], [r - 0.06, top - 0.06], [0, top - 0.06]] : [[0.12, 0], [r, top * 0.45], [r * 0.85, top * 0.7], [0.05, top * 0.9], [0.03, top], [0, top]];
  const L = (p) => [96, 48, 24].map((n) => new THREE.LatheGeometry(p.map((q) => new THREE.Vector2(...q)), n)), at = new THREE.Vector3(0, neck + 0.05, 0);
  rig.addMesh('body', L(body), 'body'); rig.addMesh('head', L(head).map((g) => g.translate(at.x, at.y, at.z)), 'face'); rig.addMesh('collar', [48, 32, 20].map((n) => new THREE.TorusGeometry(0.2, 0.018, 10, n).rotateX(Math.PI / 2).translate(0, neck + 0.012, 0)), 'metal');
  return definePiece(rig, { idle(t) { rig.turn('body', 0, Math.sin(t * 0.8 + rig.variant) * 0.03, 0); } });
}
