// Just enough chess to prove that a scripted scene is legal. Plain data, no Three.js.
// Castling, en passant and promotion are not supported and are rejected as illegal.
import { startingPosition } from '../pieces/index.js';

const LINES = { rook: [[1, 0], [-1, 0], [0, 1], [0, -1]], bishop: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
LINES.queen = LINES.king = [...LINES.rook, ...LINES.bishop];

export const other = (court) => (court === 'hearth' ? 'tide' : 'hearth');
export const toSquare = (name) => [name.charCodeAt(0) - 97, +name[1] - 1];
export const toName = (file, rank) => String.fromCharCode(97 + file) + (rank + 1);
const inside = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;

/** The 32 pieces. A piece's id is the square it starts on and never changes. */
export const startingCast = () => startingPosition().map((p) => ({ ...p, id: toName(p.file, p.rank) }));

/** A position is a Map from square name to cast member. */
export const startingBoard = (cast = startingCast()) => new Map(cast.map((p) => [toName(p.file, p.rank), p]));

/** Squares a piece reaches, ignoring whether its own king is left in check. */
function reach(board, from) {
  const p = board.get(from), [f, r] = toSquare(from), out = [];
  const add = (x, y) => { if (!inside(x, y)) return false; const n = toName(x, y), q = board.get(n); if (q?.court !== p.court) out.push(n); return !q; };
  if (p.type === 'pawn') {
    const d = p.court === 'hearth' ? 1 : -1, one = toName(f, r + d), free = (n) => !board.has(n);
    if (inside(f, r + d) && free(one)) { out.push(one); const two = toName(f, r + 2 * d); if (r === (d > 0 ? 1 : 6) && free(two)) out.push(two); }
    for (const s of [-1, 1]) if (inside(f + s, r + d) && board.get(toName(f + s, r + d))?.court === other(p.court)) out.push(toName(f + s, r + d));
  } else if (p.type === 'knight') for (const [x, y] of KNIGHT) add(f + x, r + y);
  else for (const [x, y] of LINES[p.type]) for (let k = 1; add(f + x * k, r + y * k) && p.type !== 'king'; k++);
  return out;
}

export function inCheck(board, court) {
  const king = [...board].find(([, p]) => p.type === 'king' && p.court === court)[0];
  return [...board].some(([sq, p]) => p.court !== court && reach(board, sq).includes(king));
}
export function moved(board, from, to) { const b = new Map(board); b.set(to, b.get(from)); b.delete(from); return b; }
export const legalMoves = (board, from) => reach(board, from).filter((to) => !inCheck(moved(board, from, to), board.get(from).court));
export const hasMove = (board, court) => [...board].some(([sq, p]) => p.court === court && legalMoves(board, sq).length > 0);
export const isMate = (board, court) => inCheck(board, court) && !hasMove(board, court);

/** Play 'e2e4' style moves from the start. Throws on the first illegal one. */
export function playGame(moves, cast = startingCast()) {
  let board = startingBoard(cast), turn = 'hearth';
  const plies = moves.map((m) => {
    const from = m.slice(0, 2), to = m.slice(2, 4), piece = board.get(from);
    if (piece?.court !== turn) throw new Error(`${m}: it is ${turn}'s turn`);
    if (!legalMoves(board, from).includes(to) || (piece.type === 'pawn' && /[18]/.test(to[1]))) throw new Error(`${m} is not a legal move here`);
    const captured = board.get(to) ?? null; board = moved(board, from, to); turn = other(turn);
    return { from, to, piece, captured, check: inCheck(board, turn), mate: isMate(board, turn) };
  });
  return { plies, board, turn };
}
