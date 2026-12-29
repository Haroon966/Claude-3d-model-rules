// Piece registry. Modules load on demand.
const LOADERS = {
  king: () => import('./king.js').then((m) => m.createKing), queen: () => import('./queen.js').then((m) => m.createQueen),
  bishop: () => import('./bishop.js').then((m) => m.createBishop), knight: () => import('./knight.js').then((m) => m.createKnight),
  rook: () => import('./rook.js').then((m) => m.createRook), pawn: () => import('./pawn.js').then((m) => m.createPawn),
};
/** createPiece('king', { court, variant, quality, lod }) */
export async function createPiece(type, opts) {
  try { return await (await LOADERS[type]())(opts); } catch (e) { // keep the scene usable while a piece is being rebuilt
    console.error(`${type}: ${e.message}. Showing the stand-in.`); return (await import('./stub.js')).createStub(type, opts);
  }
}

/** Standard starting position: [{ type, court, variant, file, rank }]. */
export function startingPosition() {
  const back = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'], out = [];
  for (const [court, r0, r1] of [['hearth', 0, 1], ['tide', 7, 6]]) for (let f = 0; f < 8; f++) out.push({ type: back[f], court, variant: f > 4 ? 1 : 0, file: f, rank: r0 }, { type: 'pawn', court, variant: f, file: f, rank: r1 });
  return out;
}
