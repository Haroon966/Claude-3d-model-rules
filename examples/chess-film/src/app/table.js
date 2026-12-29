// The side column: a flat board on which both sides are played, the list of moves, and the box for a PGN text.
import { movesFrom, CROWNS, SIDE } from './game.js';
import { toName } from '../animation/chess.js';

const $ = (id) => document.getElementById(id), GLYPH = { king: '♚', queen: '♛', rook: '♜', bishop: '♝', knight: '♞', pawn: '♟' }, PLAIN = '\uFE0E'; // PLAIN: a letter form, not an emoji
// Paul Morphy against the Duke of Brunswick and Count Isouard, Paris 1858. In the public domain.
const SAMPLE = `[Event "Paris Opera"]\n[Date "1858.??.??"]\n[White "Paul Morphy"]\n[Black "Duke Karl and Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7\n8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7\n14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

/** on: { play(move, kind), select(piece or null), go(n), toggle(), load(text), reset() }. */
export function createTable(game, on) {
  let chosen = null, options = [], turned = false, asking = null, focus = 'e2', drag = null, listed = null; const box = $('squares'), cells = new Map();
  for (let i = 0; i < 64; i++) { const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.append(document.createElement('span')); box.append(b); }
  function lay() { cells.clear(); [...box.children].forEach((b, i) => { const f = i % 8, r = 7 - (i >> 3), sq = turned ? toName(7 - f, 7 - r) : toName(f, r); b.dataset.square = sq; b.classList.toggle('dark', (f + r) % 2 === 0); b.dataset.file = i > 55 ? sq[0] : ''; b.dataset.rank = f === 0 ? sq[1] : ''; cells.set(sq, b); }); }
  lay();

  function choose(sq) { const p = sq ? game.position.board.get(sq) : null; chosen = p ? sq : null; options = p ? movesFrom(game.position, sq) : []; asking = null; on.select(p ?? null); }
  /** A square was pressed, here or on the 3D board. null: beside the board. again: pressing the chosen square lets go of it. */
  function press(sq, again = true) {
    const o = options.find((q) => q.to === sq); if (o) { if (o.crown) { asking = o; options = []; draw(); $('crown').querySelector('button').focus(); return; } settle(o); return; }
    if (sq === chosen && again) choose(null); else if (sq !== chosen) choose(sq); draw();
  }
  function settle(o, kind) { choose(null); on.play(o, kind); draw(); }

  function draw(playing = $('run').dataset.on === 'yes') {
    const { board, last } = game.position; for (const [sq, b] of cells) {
      const p = board.get(sq), g = b.firstChild, o = options.find((q) => q.to === sq), glyph = p ? GLYPH[p.type] + PLAIN : ''; if (g.textContent !== glyph) g.textContent = glyph; g.className = p?.court ?? '';
      b.classList.toggle('chosen', sq === chosen); b.classList.toggle('last', !!last && (sq === last.from || sq === last.to)); b.classList.toggle('target', !!o); b.classList.toggle('taken', !!o?.victim); b.tabIndex = sq === focus ? 0 : -1;
      b.setAttribute('aria-label', `${sq}${p ? `, ${p.court === 'hearth' ? 'white' : 'black'} ${p.type}` : ', empty'}${sq === chosen ? ', selected' : o ? ', can move here' : ''}`);
    }
    const status = asking ? 'Choose what the pawn becomes.' : game.text; if ($('status').textContent !== status) $('status').textContent = status; $('crown').hidden = !asking;
    const { White, Black } = game.tags; $('players').hidden = !(White || Black); $('players').textContent = `${White ?? 'White'} against ${Black ?? 'Black'}`;
    $('first').disabled = $('back').disabled = game.cursor === 0; $('next').disabled = $('last').disabled = $('run').disabled = game.cursor === game.plies.length; $('run').textContent = playing ? 'Pause' : 'Play'; if (playing) $('run').disabled = false; $('meet').disabled = !chosen;
    if (listed !== game.plies) { listed = game.plies; $('moves').replaceChildren(...game.plies.flatMap((p, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = p.san; b.dataset.ply = i + 1; if (i % 2) return [b]; const n = document.createElement('span'); n.textContent = `${i / 2 + 1}.`; return [n, b]; })); }
    for (const b of $('moves').querySelectorAll('button')) { const now = +b.dataset.ply === game.cursor; if (now) { b.setAttribute('aria-current', 'step'); const m = $('moves'), top = b.offsetTop - m.offsetTop; if (top < m.scrollTop || top + b.offsetHeight > m.scrollTop + m.clientHeight) m.scrollTop = top - m.clientHeight / 2; } else b.removeAttribute('aria-current'); }
  }

  // Press and press again, or drag. Both end in press().
  const squareAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#squares button')?.dataset.square ?? null;
  box.addEventListener('pointerdown', (e) => { const sq = e.target.closest('button')?.dataset.square; if (!sq || !e.isPrimary || e.button) return; focus = sq; const was = chosen === sq; if (!options.some((o) => o.to === sq) && game.position.board.has(sq)) { press(sq, false); drag = { sq, was, x: e.clientX, y: e.clientY, far: false, g: cells.get(sq).firstChild }; } else { press(sq); drag = null; } });
  addEventListener('pointermove', (e) => { if (!drag || !e.isPrimary) return; const x = e.clientX - drag.x, y = e.clientY - drag.y; if (Math.hypot(x, y) > 5) drag.far = true; if (drag.far) { drag.g.style.transform = `translate(${x}px, ${y}px)`; drag.g.style.zIndex = 2; } });
  const drop = (e) => { if (!drag) return; const d = drag; drag = null; d.g.style.transform = d.g.style.zIndex = ''; if (e.type === 'pointerup' && d.far) { const sq = squareAt(e); if (sq && options.some((o) => o.to === sq)) press(sq); } else if (d.was) press(d.sq); };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(e.target.dataset.square); return; } if (e.key === 'Escape') { choose(null); draw(); return; }
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key]; if (!by) return; e.preventDefault(); const i = [...box.children].indexOf(e.target), j = i + by; if (j < 0 || j > 63 || (Math.abs(by) === 1 && i >> 3 !== j >> 3)) return; focus = box.children[j].dataset.square; draw(); box.children[j].focus();
  });

  for (const k of CROWNS) { const b = document.createElement('button'); b.type = 'button'; b.textContent = k[0].toUpperCase() + k.slice(1); b.addEventListener('click', () => asking && settle(asking, k)); $('crown').append(b); }
  $('moves').addEventListener('click', (e) => { const n = e.target.dataset?.ply; if (n) on.go(+n); }); $('first').addEventListener('click', () => on.go(0)); $('back').addEventListener('click', () => on.go(game.cursor - 1)); $('next').addEventListener('click', () => on.go(game.cursor + 1)); $('last').addEventListener('click', () => on.go(game.plies.length));
  $('run').addEventListener('click', () => on.toggle()); $('new-game').addEventListener('click', () => { choose(null); on.reset(); }); $('turn').addEventListener('click', () => { turned = !turned; lay(); draw(); });
  const sheet = $('pgn'), text = $('pgn-text'), wrong = $('pgn-error'), say = (m) => { wrong.textContent = m; wrong.hidden = !m; };
  $('open-pgn').addEventListener('click', () => { say(''); sheet.showModal(); }); $('pgn-cancel').addEventListener('click', () => sheet.close()); $('pgn-sample').addEventListener('click', () => { text.value = SAMPLE; say(''); });
  $('pgn-file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 5e6) say('This file is larger than 5 MB. Paste a single game instead.'); else { text.value = await f.text(); say(''); } e.target.value = ''; });
  $('pgn-form').addEventListener('submit', (e) => { e.preventDefault(); try { on.load(text.value); choose(null); draw(); sheet.close(); } catch (err) { say(err.message); } });

  return { draw, press, clear() { choose(null); }, get marks() { const l = game.position.last; return chosen ? [{ square: chosen, style: 'from', amount: 0.8 }, ...options.map((o) => ({ square: o.to, style: o.victim ? 'capture' : 'move', amount: 0.7 }))] : l ? [l.from, l.to].map((square) => ({ square, style: 'from', amount: 0.3 })) : []; }, get chosen() { return chosen ? game.position.board.get(chosen) : null; }, isTarget: (sq) => options.some((o) => o.to === sq) };
}
