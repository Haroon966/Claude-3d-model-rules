// The small flat board in the corner of a filmed game, drawn into the picture itself so that an exported frame carries it.
import * as THREE from 'three';
import { toSquare } from './chess.js';
import { lerp, clamp } from '../math.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif', SIGNS = '"DejaVu Sans", "Segoe UI Symbol", "Noto Sans Symbols 2", "Apple Symbols", sans-serif', GLYPH = { king: '♚', queen: '♛', rook: '♜', bishop: '♝', knight: '♞', pawn: '♟' };
const INK = { hearth: ['#fdf3df', '#6b1514'], tide: ['#0d3b3d', '#d9e4e0'] };

/** draw({ board, after, move, p: 0..1 on its way, amount, names }) paints over whatever is on the renderer's current target. */
export function createDiagram(renderer) {
  const paper = document.createElement('canvas'), pen = paper.getContext('2d'), size = new THREE.Vector2(), flat = new THREE.OrthographicCamera(0, 1, 1, 0, 0, 1), scene = new THREE.Scene();
  const map = new THREE.CanvasTexture(paper); map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, fog: false })); panel.frustumCulled = false; scene.add(panel);

  function paint({ board, after, move, p, names }, cell, pad, row) {
    const done = p >= 1, shown = done && move ? after : board, spot = (sq) => { const [f, r] = toSquare(sq); return [pad + f * cell, pad + row + (7 - r) * cell]; };
    pen.fillStyle = '#1f1a17'; pen.fillRect(0, 0, paper.width, paper.height); pen.textBaseline = 'middle';
    for (const [court, y] of [['tide', (pad + row) / 2], ['hearth', pad * 1.5 + row * 1.5 + 8 * cell]]) {
      const [name, elo] = names[court]; pen.textAlign = 'right'; pen.font = `400 ${cell * 0.5}px ${FONT}`; pen.fillStyle = '#bdb2a6'; if (elo) pen.fillText(elo, pad + 8 * cell, y);
      pen.textAlign = 'left'; pen.font = `600 ${cell * 0.56}px ${FONT}`; pen.fillStyle = '#ece7e0'; pen.fillText(name, pad, y, cell * (elo ? 6.6 : 8));
    }
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) { const sq = 'abcdefgh'[f] + (r + 1), last = move && (sq === move.from || sq === move.to), dark = (f + r) % 2 === 0; pen.fillStyle = last ? (dark ? '#a98436' : '#d8bd62') : dark ? '#8a5b3f' : '#d9b988'; pen.fillRect(...spot(sq), cell, cell); }
    pen.textAlign = 'center'; pen.font = `${cell * 0.84}px ${SIGNS}`; pen.lineJoin = 'round'; pen.lineWidth = cell * 0.07;
    const put = (c, x, y) => { const [fill, edge] = INK[c.court], g = `${GLYPH[c.type]}\uFE0E`; pen.strokeStyle = edge; pen.fillStyle = fill; pen.strokeText(g, x + cell / 2, y + cell * 0.54); pen.fillText(g, x + cell / 2, y + cell * 0.54); };
    const going = done || !move ? [] : [[move.from, move.to], ...(move.rook ? [move.rook] : [])]; for (const [sq, c] of shown) if (!going.some(([from]) => from === sq)) put(c, ...spot(sq));
    for (const [from, to] of going) { const A = spot(from), B = spot(to); put(board.get(from), lerp(A[0], B[0], p), lerp(A[1], B[1], p)); }
  }
  return {
    draw(d) {
      if (!d || d.amount <= 0.002) return; renderer.getDrawingBufferSize(size); const cell = Math.max(8, Math.round(Math.min(size.y, size.x * 0.56) * 0.035)), pad = Math.round(cell * 0.32), row = Math.round(cell * 0.95), w = pad * 2 + cell * 8, h = pad * 2 + row * 2 + cell * 8, edge = Math.round(size.y * 0.055);
      if (paper.width !== w || paper.height !== h) { paper.width = w; paper.height = h; map.dispose(); } paint(d, cell, pad, row); map.needsUpdate = true;
      flat.right = size.x; flat.top = size.y; flat.updateProjectionMatrix(); panel.scale.set(w, h, 1); panel.position.set(size.x - edge - w / 2, edge + h / 2, -0.5); panel.material.opacity = clamp(d.amount);
      const auto = renderer.autoClear; renderer.autoClear = false; renderer.render(scene, flat); renderer.autoClear = auto;
    },
  };
}
