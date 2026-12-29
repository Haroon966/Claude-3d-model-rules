// Loads the board, the workshop and the cast. A part that fails is reported and replaced or left out.
import * as THREE from 'three';
import { material } from '../materials.js';
import { panelEnvironment } from '../studio.js';
import { TABLE_Y, BOARD_OUTER, BOARD_THICKNESS } from '../constants.js';
import { createPiece } from '../pieces/index.js';
import { startingCast } from '../animation/chess.js';

function plainWorkshop(renderer, quality) {
  const root = new THREE.Group(), table = new THREE.Mesh(new THREE.BoxGeometry(26, 0.8, 16).translate(0, TABLE_Y - 0.4, 0), material('oakTable', { quality, grain: 'x' })), lamp = new THREE.DirectionalLight(0xffd2a0, 3);
  table.receiveShadow = true; lamp.position.set(7, 9, 4); lamp.castShadow = true; Object.assign(lamp.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 26 }); lamp.shadow.mapSize.setScalar(1024); lamp.shadow.normalBias = 0.02; root.add(table, lamp);
  return { root, environment: panelEnvironment(renderer, [{ at: [-9, 6, 2], size: [6, 9], color: 0x9db8e0, power: 9 }, { at: [8, 4, -3], size: [3, 3], color: 0xffc890, power: 18 }], 0x24201d), background: new THREE.Color(0x14110f), exposure: 1.25, update() {}, dispose() {} };
}
function plainBoard(quality) {
  const root = new THREE.Mesh(new THREE.BoxGeometry(BOARD_OUTER * 2, BOARD_THICKNESS, BOARD_OUTER * 2).translate(0, -BOARD_THICKNESS / 2, 0), material('boardFrame', { quality, grain: 'x' })); root.receiveShadow = true;
  return { root, highlight() {}, clearHighlights() {}, dispose() {} };
}

/** onProgress(done, total). Returns { members, board, env, failed: [names] }. */
export async function loadWorld({ renderer, quality, onProgress }) {
  const cast = startingCast(), total = cast.length + 2, failed = []; let done = 0;
  const step = (v) => { onProgress(++done, total); return v; };
  const part = (name, load, spare) => load().catch((e) => { console.error(`${name}: ${e?.message ?? e}`); failed.push(name); return spare(); }).then(step);
  const [board, env, ...members] = await Promise.all([
    part('board', async () => (await import('../board.js')).createBoard({ renderer, quality }), () => plainBoard(quality)),
    part('workshop', async () => (await import('../environment.js')).createEnvironment({ renderer, quality }), () => plainWorkshop(renderer, quality)),
    ...cast.map((c) => part(`${c.court} ${c.type} ${c.id}`, async () => ({ ...c, piece: await createPiece(c.type, { court: c.court, variant: c.variant, quality }) }), () => null)),
  ]);
  return { board, env, members: members.filter(Boolean), cast, failed };
}
