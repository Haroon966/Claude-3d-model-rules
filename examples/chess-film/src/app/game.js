// The game itself: full rules, notation, and a line of moves that can be stepped through. No drawing and no clock.
// A position is { board, turn, touched, last, crowned } and is never changed. Hearth is White, Tide is Black.
// Castling, en passant and promotion are added here to the plain moves of chess.js.
import { startingCast, startingBoard, legalMoves, inCheck, moved, other, toSquare, toName } from '../animation/chess.js';

const take = (board, sq) => { const b = new Map(board); b.delete(sq); return b; }, LETTER = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: '' }, KIND = { Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
export const CROWNS = ['queen', 'rook', 'bishop', 'knight'], SIDE = { hearth: 'Hearth (White)', tide: 'Tide (Black)' };
export const opening = () => ({ board: startingBoard(startingCast()), turn: 'hearth', touched: new Set(), last: null, crowned: [] });

/** Every legal move of the piece on a square: [{ from, to, victim: square or null, rook?: [from, to], crown?: true }]. */
export function movesFrom({ board, touched, last, turn }, from) {
  const p = board.get(from); if (p?.court !== turn) return []; const [f, r] = toSquare(from), out = legalMoves(board, from).filter((to) => board.get(to)?.type !== 'king').map((to) => ({ from, to, victim: board.has(to) ? to : null, ...(p.type === 'pawn' && /[18]/.test(to[1]) ? { crown: true } : {}) }));
  if (p.type === 'pawn' && last?.piece.type === 'pawn' && Math.abs(toSquare(last.from)[1] - toSquare(last.to)[1]) === 2) {
    const [lf, lr] = toSquare(last.to), to = toName(lf, (toSquare(last.from)[1] + lr) / 2); if (lr === r && Math.abs(lf - f) === 1 && !inCheck(moved(take(board, last.to), from, to), p.court)) out.push({ from, to, victim: last.to });
  }
  if (p.type === 'king' && !touched.has(p.id) && !inCheck(board, p.court)) for (const [corner, dir] of [[7, 1], [0, -1]]) {
    const at = toName(corner, r), rook = board.get(at); if (rook?.type !== 'rook' || rook.court !== p.court || touched.has(rook.id)) continue;
    let clear = true; for (let k = f + dir; k !== corner; k += dir) if (board.has(toName(k, r))) clear = false; const over = toName(f + dir, r), to = toName(f + 2 * dir, r);
    if (clear && !inCheck(moved(board, from, over), p.court) && !inCheck(moved(board, from, to), p.court)) out.push({ from, to, victim: null, rook: [at, over] });
  }
  return out;
}
export const allMoves = (s) => [...s.board].flatMap(([sq, p]) => (p.court === s.turn ? movesFrom(s, sq) : []));

/** Plays one move. Returns { ...move, piece, victimPiece, rookPiece, queen (the promoted piece), before, after, san, over }. over: null, 'mate' or 'stalemate'. */
export function play(s, m, kind = 'queen') {
  const piece = s.board.get(m.from), victimPiece = m.victim ? s.board.get(m.victim) : null, rookPiece = m.rook ? s.board.get(m.rook[0]) : null; let board = moved(m.victim ? take(s.board, m.victim) : s.board, m.from, m.to), queen = null, crowned = s.crowned; if (m.rook) board = moved(board, ...m.rook);
  if (m.crown) { queen = { type: kind, court: piece.court, variant: 0, id: `${piece.court}-${kind}-${crowned.filter((q) => q.court === piece.court).length}` }; board.set(m.to, queen); crowned = [...crowned, queen]; }
  const after = { board, turn: other(s.turn), touched: new Set([...s.touched, piece.id, ...(rookPiece ? [rookPiece.id] : [])]), last: { from: m.from, to: m.to, piece }, crowned }, check = inCheck(board, after.turn), stuck = !allMoves(after).length, over = stuck ? (check ? 'mate' : 'stalemate') : null;
  let san; if (m.rook) san = m.to[0] === 'g' ? 'O-O' : 'O-O-O'; else {
    const twins = piece.type === 'pawn' ? [] : [...s.board].filter(([sq, p]) => sq !== m.from && p.type === piece.type && p.court === piece.court && movesFrom(s, sq).some((q) => q.to === m.to)).map(([sq]) => sq);
    const which = piece.type === 'pawn' ? (m.victim ? m.from[0] : '') : !twins.length ? '' : twins.every((q) => q[0] !== m.from[0]) ? m.from[0] : twins.every((q) => q[1] !== m.from[1]) ? m.from[1] : m.from;
    san = `${LETTER[piece.type]}${which}${m.victim ? 'x' : ''}${m.to}${queen ? `=${LETTER[kind]}` : ''}`;
  }
  return { ...m, piece, victimPiece, rookPiece, queen, before: s, after, san: san + (over === 'mate' ? '#' : check ? '+' : ''), over };
}

/** Reads the first game of a PGN text. Returns { tags, plies, result }. Throws an Error with a plain message. */
export function readPgn(text) {
  const bare = text.replace(/^\uFEFF/, '').replace(/^%.*$/gm, ''), tags = {}; let body = bare.replace(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm, (_, k, v) => { tags[k] ??= v.replace(/\\(.)/g, '$1'); return ''; });
  if (tags.FEN || (tags.Variant && !/^(standard|chess)$/i.test(tags.Variant))) throw new Error('This game does not begin from the usual starting position, so it cannot be shown.');
  body = body.replace(/\{[^}]*\}/g, ' ').replace(/;.*$/gm, ' '); for (let was = ''; was !== body;) { was = body; body = body.replace(/\([^()]*\)/g, ' '); }
  const words = body.replace(/\$\d+/g, ' ').replace(/\be\.p\./g, ' ').replace(/\d+\s*\.+/g, ' ').split(/\s+/).map((w) => w.replace(/[!?]+/g, '')).filter(Boolean), plies = []; let s = opening(), result = tags.Result ?? '*';
  for (const w of words) {
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(w)) { result = w; break; }
    const spot = `move ${Math.floor(plies.length / 2) + 1}${plies.length % 2 ? ' for Black' : ' for White'}`; let found, kind = 'queen'; const castle = w.match(/^([O0]-[O0](-[O0])?)[+#]*$/i);
    if (castle) found = allMoves(s).filter((m) => m.rook && (m.to[0] === 'c') === !!castle[2]);
    else {
      const q = w.replace('-', '').match(/^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([QRBNqrbn]))?[+#]*$/); if (!q) throw new Error(`“${w.slice(0, 20)}” at ${spot} is not a chess move.`);
      if (q[5]) kind = KIND[q[5].toUpperCase()]; found = allMoves(s).filter((m) => m.to === q[4] && (!q[2] || m.from[0] === q[2]) && (!q[3] || m.from[1] === q[3]) && (q[1] ? LETTER[s.board.get(m.from).type] === q[1] : q[2] && q[3] ? true : s.board.get(m.from).type === 'pawn'));
    }
    if (found.length !== 1) throw new Error(`“${w}” at ${spot} ${found.length ? 'fits more than one piece' : 'is not possible in this position'}.`); const p = play(s, found[0], kind); plies.push(p); s = p.after;
  }
  if (!plies.length) throw new Error('No moves were found in this text.'); return { tags, plies, result };
}

/** A line of moves and a place in it. */
export function createGame() {
  let plies = [], cursor = 0, tags = {}, result = '*';
  return {
    get plies() { return plies; }, get cursor() { return cursor; }, get tags() { return tags; }, get result() { return result; }, get position() { return cursor ? plies[cursor - 1].after : opening0; }, get over() { return cursor ? plies[cursor - 1].over : null; },
    reset() { plies = []; cursor = 0; tags = {}; result = '*'; },
    load(text) { const g = readPgn(text); ({ plies, tags, result } = g); cursor = 0; return g; },
    /** Plays a move from here. Moves that came after this place are dropped, unless it is the same move again. */
    add(m, kind) { const p = play(this.position, m, kind); if (plies[cursor]?.san !== p.san) { plies = [...plies.slice(0, cursor), p]; result = '*'; tags = {}; } cursor++; return p; },
    go(n) { cursor = Math.max(0, Math.min(plies.length, n)); },
    get text() {
      const s = this.position; if (this.over) return this.over === 'mate' ? `Checkmate. ${SIDE[other(s.turn)]} wins.` : 'Stalemate. The game is a draw.';
      if (cursor && cursor === plies.length && result !== '*') return result === '1-0' ? `${SIDE.hearth} won this game.` : result === '0-1' ? `${SIDE.tide} won this game.` : 'This game was drawn.';
      return `${SIDE[s.turn]} to move.${inCheck(s.board, s.turn) ? ' The king is in check.' : ''}`;
    },
  };
}
const opening0 = opening();
