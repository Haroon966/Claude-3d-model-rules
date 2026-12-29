// The score of the film. Every note is written out below; the instruments are small physical-style models.
// The theme is a chess move: a leap and then a step to the side (1 5 4, 6 5, 3 4 2, 5). Every chapter is built on it.
// Each shot of the film holds a whole number of beats, so every cut falls on a beat and the tempo bends to reach it.
import { SR, rng } from './dsp.js';

// ---------- the score
// name:beats, + joins the notes of a chord, r is a rest, | must fall on a bar line. unit: length of one count in beats.
const times = (n, s) => Array(n).fill(s).join(' ');
/** Chords on the second half of every beat. */
const off = (s) => s.split(' ').map((c) => (c === '-' ? 'r:1' : `r:.5 ${c}:.5`)).join(' ');
/** The same with a swing, for the bishop and the knight. */
const sly = (s) => s.split(' ').map((c) => (c === '-' ? 'r:3' : `r:2 ${c}:1`)).join(' ');

// shots: beats per shot. bars: beats per bar, the last one repeats. parts: [instrument, gain, share of the note that sounds, notes].
const SCORE = {
  // The first half of the theme, a question. D major.
  opening: {
    shots: [12], bars: [3], dyn: [1.15],
    chords: 'D:3 | G:2 D:1 | Bm:1 Em:1 A7:1 | A:3',
    parts: {
      melody: ['lute', 1, 1.5, 'D4:1 A4:1.5 G4:.5 | B4:2 A4:1 | F#4:1 G4:1.5 E4:.5 | A4:3'],
      descant: ['recorder', 0.42, 0.98, 'r:3 | r:3 | D5:1 E5:1.5 C#5:.5 | E5:2.5 r:.5'],
      inner: ['dulcimer', 0.36, 2, 'r:.5 A3:.5 F#3:.5 A3:.5 D4:.5 A3:.5 | r:.5 B3:.5 D4:.5 B3:.5 r:.5 D4:.5 | r:.5 D4:.5 r:.5 B3:.5 r:.5 C#4:.5 | r:.5 E3:.5 A3:.5 C#4:.5 E4:1'],
      tenor: ['viol', 0.34, 1, 'F#3:3 | G3:2 A3:1 | B3:1 G3:2 | E3:3'],
      bass: ['bass', 0.8, 1.2, 'D3:3 | G2:2 F#2:1 | B2:1 E3:1 C#3:1 | A2:3'],
    },
  },
  // A sarabande: slow three, weight on the second beat, the tune down in the viol. D major, D minor where Morcant steps in.
  king: {
    shots: [2, 2, 2, 3, 4, 4, 5, 5], bars: [3], dyn: [0.8, 0.8, 0.8, 0.95, 0.95, 0.95, 0.85, 1.05],
    chords: 'D:3 | G:1 Gm:1 D:1 | Bm:1 Em:1 A7:1 | A:3 | D:1 Dm:2 | Gm:2 Bb:1 | F:1 Gm:1 Dm:1 | Em7b5:1 A7:2 | D:2 F#7:1',
    parts: {
      bed: ['bassviol', 0.3, 1, `r:3 | r:3 | r:3 | A2:3 | r:2 G2:1 | G2:3 | ${times(3, 'r:3 |')}`],
      melody: ['viol', 1, 1, 'D3:1 A3:1.5 G3:.5 | B3:1 Bb3:1 A3:1 | F#3:1 G3:1.5 E3:.5 | A3:1.9 r:1.1 | D3:1 A3:1.5 G3:.4 r:.1 | r:1 Bb3:1 D4:1 | C4:1 Bb3:1 A3:1 | G3:1 A3:1 B3:.5 C#4:.5 | D4:2 C#4:1'],
      descant: ['recorder', 0.4, 1, `${times(7, 'r:3 |')} r:1 E5:1 G5:1 | F#5:2 E5:1`],
      inner: ['lute', 0.72, 1.6, 'r:1 A3+D4+F#4:2 | B3+D4+G4:1 Bb3+D4+G4:1 A3+D4+F#4:1 | B3+D4+F#4:1 B3+E4+G4:1 A3+C#4+G4:1 | A3+C#4+E4:1.5 r:1.5 | A3+D4+F#4:1 A3+D4+F4:1.6 r:.4 | r:1 Bb3+D4+G4:1 Bb3+D4+F4:1 | A3+C4+F4:1 Bb3+D4+G4:1 A3+D4+F4:1 | Bb3+D4+G4:1 A3+C#4+E4:1 A3+E4+G4:1 | A3+D4+F#4:2 A#3+E4+F#4:1'],
      bass: ['bassviol', 0.72, 1, 'D2:3 | G2:2 F#2:1 | B2:1 E2:1 A2:1 | A2:1.8 r:1.2 | F#2:1 F2:1.9 r:.1 | r:1 G2:1 Bb2:1 | A2:1 G2:1 F2:1 | E2:1 A2:2 | D2:2 A#2:1'],
      drum: ['drum', 0.6, 1, 'low:1 soft:2 | r:1 soft:1 r:1 | low:1 soft:2 | soft:1 r:2 | low:1 soft:2 | r:2 low:1 | r:1 soft:1 r:1 | r:1 low:1 soft:1 | low:3'],
    },
  },
  // Twice as fast, all points and edges: runs that stop dead before the blade. B minor, C major for Maren's cold side step.
  queen: {
    shots: [4, 4, 4, 4, 6, 6, 8, 8], bars: [4], dyn: [0.85, 0.9, 0.85, 0.95, 0.95, 0.95, 0.85, 1.05],
    chords: 'Bm:4 | Bm:1 Em:.5 C#m7b5:.5 F#7:2 | C:4 | F#7:4 | Bm:4 | G:2 Em:1 C:1 | C:2 F#7:2 | Bm:2 G:1 F#:1 | Bm:1 Em:1 F#:2 | D:2 G:1 D:1 | Em:1 C:1 B7:2',
    parts: {
      bed: ['bassviol', 0.5, 1, `${times(4, 'r:4 |')} B2:4 | r:2 E2:1 C3:1 | C3:2 r:2 | ${times(4, 'r:4 |')}`],
      melody: ['dulcimer', 1, 0.9, 'B4:.5 F#5:1 E5:.25 F#5:.25 G5:.5 F#5:1 r:.5 | D5:.5 E5:1 C#5:.5 F#5:1.5 r:.5 | C5:.5 G5:1 F#5:.25 G5:.25 A5:.5 G5:1 r:.5 | E5:.25 D5:.25 C#5:.25 B4:.25 A#4:.25 B4:.25 C#5:.25 D5:.25 E5:.25 F#5:.25 G5:.25 E5:.25 F#5:.5 r:.5 | B4:.25 C#5:.25 D5:.25 E5:.25 F#5:.25 G5:.25 A5:.25 B5:.25 r:1.25 F#5:.25 D5:.5 | B5:.25 A5:.25 G5:.25 F#5:.25 D5:.5 B4:.5 E4:.25 F#4:.25 G4:.25 A4:.25 B4:.25 C5:.25 D5:.25 E5:.25 | r:1.25 G5:.25 E5:.5 D5:.25 C#5:.25 B4:.25 A#4:.25 F#4:.5 r:.5 | r:4 | r:4 | D5:.5 A5:1 G5:.5 B5:1 A5:1 | F#5:.5 G5:1 E5:.5 D#5:1 B4:1'],
      song: ['recorder', 0.75, 0.98, `${times(7, 'r:4 |')} F#5:1.5 E5:.5 D5:1 C#5:1 | B4:1.5 C#5:.5 A#4:1.5 r:.5 | r:2 D5:1 F#5:1 | r:4`],
      inner: ['lute', 0.5, 0.7, [off('D4+F#4 D4+F#4 D4+F#4 D4+F#4'), off('D4+F#4 E4+G4 C#4+E4 C#4+E4'), off('E4+G4 E4+G4 E4+G4 E4+G4'), off('C#4+E4 C#4+E4 C#4+E4 C#4+E4'), off('D4+F#4 D4+F#4 - D4+F#4'), off('B3+D4 B3+D4 B3+E4 C4+E4'), off('- C4+E4 A#3+E4 A#3+C#4'), 'r:4', 'r:4', off('F#4+A4 F#4+A4 G4+B4 F#4+A4'), off('G4+B4 E4+C5 D#4+A4 D#4+A4')].join(' | ')],
      tenor: ['viol', 0.55, 1, `${times(7, 'r:4 |')} D4:1 D4:1 B3:1 C#4:1 | D4:1 B3:1 C#4:1.6 r:.4 | r:4 | r:4`],
      bass: ['bass', 0.95, 0.85, 'B2:1 F#3:1 B2:1 F#3:1 | B2:1 E3:1 F#3:1 F#2:1 | C3:1 G3:1 C3:1 G2:1 | F#2:1 C#3:1 F#3:1 A#2:1 | B2:1 D3:1 r:1.5 B2:.5 | G2:1 B2:1 G2:1 C3:1 | r:1.5 C3:.5 F#2:1 F#3:1 | B2:1 B2:1 G2:1 A#2:1 | B2:1 E2:1 F#2:2 | D3:1 F#3:1 G3:1 D3:1 | E3:1 C3:1 B2:1 B2:1'],
      drum: ['drum', 0.34, 1, `${times(4, 'tak:1 r:.5 tak:.5 soft:1 tak:1 |')} tak:.5 tak:.5 tak:.5 tak:.5 r:2 | tak:1 r:1 tak:.5 tak:.5 tak:.5 tak:.5 | r:2 soft:1 tak:1 | soft:4 | r:4 | low:1 tak:1 soft:1 tak:1 | tak:1 r:.5 tak:.5 soft:2`],
    },
  },
  // A crooked little waltz in E minor. The tune slides past its notes by half steps and is never quite where it should be.
  bishop: {
    unit: 1 / 3, shots: [3, 3, 3, 3, 4, 4, 6, 6], bars: [3, 3, 3, 3, 4, 4, 3], dyn: [1, 1.05, 1, 1.1, 1.1, 1.1, 1, 1.15],
    chords: 'Em:6 Am:3 | C:3 G:3 Em:3 | F:6 B7:3 | Em:6 B7:3 | Am:6 Em:3 B7:3 | Dm:6 F:3 B7:3 | Em:6 C:3 | B7:3 G:3 A7:3 | C:6 D:3 | G:3 Am:3 D7:3',
    parts: {
      bed: ['bassviol', 0.42, 1, `${times(4, 'r:9 |')} A2:7.5 r:4.5 | D3:7.5 r:4.5 | ${times(4, 'r:9 |')}`],
      melody: ['recorder', 1, 0.92, 'E4:2 B4:3 A#4:1 A4:3 | C5:3 B4:2 A4:1 G4:3 | A4:2 F4:4 D#4:3 | E4:3 F#4:1 G4:1 G#4:1 A4:1 A#4:1 B4:1 | C5:1.5 B4:1.5 r:4.5 G4:1.5 F#4:2 E4:1 | Bb4:1.5 A4:1.5 r:4.5 F4:1.5 E4:2 D#4:1 | G4:3 F#4:2 F4:1 E4:3 | D#4:3 D4:3 C#4:3 | C4:2 G4:3 F#4:1 A4:3 | B4:3 A4:3 F#4:3'],
      inner: ['lute', 0.6, 0.9, [sly('G3+B3 G3+B3 A3+E4'), sly('G3+C4 G3+B3 G3+B3'), sly('A3+C4 A3+C4 A3+B3'), sly('G3+B3 G3+B3 A3+B3'), sly('A3+C4 - G3+B3 A3+B3'), sly('A3+D4 - A3+C4 A3+B3'), sly('G3+B3 G3+B3 G3+C4'), sly('A3+B3 G3+B3 G3+A3'), sly('G3+C4 G3+C4 F#3+D4'), sly('G3+B3 A3+C4 F#3+C4')].join(' | ')],
      tenor: ['viol', 0.4, 1, `${times(4, 'r:9 |')} r:12 | r:12 | B3:6 C4:3 | B3:6 A3:3 | G3:6 A3:3 | B3:3 C4:6`],
      bass: ['bass', 0.95, 1, 'E3:4 r:2 C3:3 | C3:3 D3:3 E3:3 | F3:3 C3:3 B2:3 | E3:3 D3:3 D#3:3 | A2:3 r:4.5 E3:1.5 B2:3 | D3:3 r:4.5 F2:1.5 B2:3 | E3:3 B2:3 C3:3 | B2:3 B2:3 A2:3 | C3:6 D3:3 | G2:3 C3:3 D3:3'],
      taps: ['wood', 0.24, 1, 'r:5 hi:1 r:3 | r:5 hi:1 r:3 | r:5 lo:1 r:3 | r:9 | r:9 r:2 hi:1 | r:9 r:2 lo:1 | r:9 | r:9 | r:5 hi:1 r:2 lo:1 | r:5 hi:1 r:3'],
    },
  },
  // Six eight at a gallop in G major. The spare beat in the move is the jump.
  knight: {
    unit: 1 / 3, shots: [4, 4, 4, 5, 6, 6, 8, 8], bars: [2, 2, 2, 2, 2, 2, 2, 3, 2], dyn: [0.85, 0.9, 0.85, 1, 0.95, 0.95, 0.85, 1.05],
    chords: 'G:6 | C:3 G:3 | G:3 Am:3 | D:3 G:3 | Gm:6 | Cm:3 Gm:3 | C:6 | D:3 G:3 D:3 | G:6 | G:3 D:3 | D7:3 G:3 | Gm:6 | Gm:3 D:3 | D7:3 Gm:3 | Eb:6 | Bb:6 | F:6 | G:3 D:3 | G:6 | C:3 G:3 | G:3 Am:3 | D:3 A7:3',
    parts: {
      bed: ['bassviol', 0.42, 1, `${times(7, 'r:6 |')} r:9 | r:6 | D3:6 | r:6 | r:6 | D3:6 | r:6 | ${times(8, 'r:6 |')}`],
      melody: ['dulcimer', 1, 1.1, 'G4:2 D5:3 C5:1 | E5:3 D5:3 | B4:2 C5:3 A4:1 | D5:3 B4:1 C5:1 D5:1 | G4:2 D5:3 C5:1 | Eb5:3 D5:3 | G4:1 A4:1 B4:1 C5:1 D5:1 E5:1 | F#5:1 G5:1 A5:1 B5:2 A5:1 D5:3 | D5:1 E5:1 F#5:1 G5:2 A5:1 | B5:1 r:3 D5:1 E5:1 | C5:2 A4:1 G4:3 | D5:1 Eb5:1 F5:1 G5:2 A5:1 | Bb5:1 r:3 D5:1 Eb5:1 | C5:2 A4:1 Bb4:3 | G5:3 F5:2 Eb5:1 | D5:3 C5:2 Bb4:1 | A4:3 C5:3 | B4:3 A4:3 | G4:2 D5:3 C5:1 | E5:3 D5:3 | B4:2 C5:3 A4:1 | D5:3 C#5:3'],
      descant: ['recorder', 0.5, 0.95, `${times(6, 'r:6 |')} E5:6 | F#5:3 G5:3 F#5:3 | ${times(9, 'r:6 |')} D5:3 F#5:3 | G5:2 B5:3 A5:1 | G5:3 B5:3 | D5:2 E5:3 C5:1 | F#5:3 E5:3`],
      inner: ['lute', 0.55, 0.8, ['B3+D4 B3+D4', 'C4+E4 B3+D4', 'B3+D4 C4+E4', 'A3+F#4 B3+D4', 'Bb3+D4 Bb3+D4', 'C4+Eb4 Bb3+D4', 'C4+E4 C4+E4', 'A3+F#4 B3+G4 A3+F#4', 'B3+D4 B3+D4', '- A3+F#4', 'A3+C4 B3+D4', 'Bb3+D4 Bb3+D4', '- A3+F#4', 'A3+C4 Bb3+D4', 'Bb3+G4 Bb3+G4', 'Bb3+F4 Bb3+F4', 'A3+F4 C4+F4', 'B3+G4 A3+F#4', 'B3+D4 B3+D4', 'C4+E4 B3+D4', 'B3+D4 C4+E4', 'A3+F#4 A3+E4'].map(sly).join(' | ')],
      tenor: ['viol', 0.42, 1, `${times(4, 'r:6 |')} G3:6 | Eb3:3 G3:3 | r:6 | r:9 | ${times(6, 'r:6 |')} Bb3:6 | F3:6 | C4:6 | D4:6 | r:6 | r:6 | r:6 | A3:6`],
      bass: ['bass', 1, 0.9, 'G2:3 D3:3 | C3:3 G2:3 | G2:3 C3:3 | D3:3 G2:3 | G2:3 D3:3 | C3:3 G2:3 | C3:3 E3:3 | D3:3 G2:3 D3:3 | G2:3 B2:3 | G2:1 r:3 D3:2 | F#2:3 G2:3 | G2:3 Bb2:3 | G2:1 r:3 D3:2 | F#2:3 G2:3 | Eb3:3 Eb3:3 | Bb2:3 Bb2:3 | F2:3 A2:3 | G2:3 D3:3 | G2:3 B2:3 | C3:3 G2:3 | G2:3 C3:3 | D3:3 A2:3'],
      drum: ['drum', 0.42, 1, `${times(7, 'soft:2 tak:1 tak:2 tak:1 |')} soft:2 tak:1 low:3 soft:3 | soft:2 tak:1 tak:1 tak:1 tak:1 | r:6 | soft:2 tak:1 tak:3 | soft:2 tak:1 tak:1 tak:1 tak:1 | r:6 | soft:2 tak:1 tak:3 | soft:6 | r:3 soft:3 | r:6 | r:5 tak:1 | ${times(3, 'low:2 tak:1 tak:2 tak:1 |')} low:3 soft:3`],
    },
  },
  // The theme becomes the ground: bass viol and drum carry it in D minor, slow and square. B natural when Dunstan is alone, B flat for Skerrow.
  rook: {
    shots: [3, 3, 3, 6, 6, 6, 8, 7], bars: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 3], dyn: [0.85, 0.85, 0.85, 0.95, 0.95, 0.95, 0.85, 1],
    chords: 'Dm:3 | G:2 Dm:1 | Gm:2 Dm:1 | Dm:1 Gm:1.5 Edim:.5 | A:3 | Dm:3 | r:1 G:1 A:1 | Bb:3 | r:1 Eb:1 A:1 | Dm:3 | Gm:1.5 Dm:.5 Gm:1 | Dm:1 A7:1 | D:2 | G:2 | D:1 E7:1 A:1',
    parts: {
      bed: ['viol', 0.2, 1, `${times(5, 'r:3 |')} D3:3 | D3:2 r:1 | D3:3 | Eb3:2 r:1 | ${times(2, 'r:3 |')} ${times(3, 'r:2 |')} r:3`],
      melody: ['viol', 0.72, 1, 'A3:3 | D4:3 | D4:3 | D4:1 Bb3:2 | A3:3 | F4:2.7 r:.3 | r:1 B3:1 C#4:1 | D4:2.7 r:.3 | r:1 Bb3:1 A3:1 | F4:1 E4:1 D4:1 | D4:1.5 C4:.5 Bb3:1 | A3:1 G3:1 | F#3:1 A3:1 | B3:1 D4:1 | F#4:1 D4:1 C#4:1'],
      descant: ['recorder', 0.42, 0.97, `r:3 | B4:2 A4:1 | ${times(9, 'r:3 |')} r:2 | F#4:1 A4:1 | B4:1 D5:1 | F#5:1 D5:1 C#5:1`],
      inner: ['lute', 0.68, 1.4, 'D3+F3+A3:3 | D3+G3+B3:2 D3+F3+A3:1 | D3+G3+Bb3:2 D3+F3+A3:1 | D3+A3:1 D3+G3:1.5 E3+G3:.5 | C#3+E3+A3:1.5 E3+A3:1.5 | D3+F3+A3:1 F3+A3:1 r:1 | r:1 D3+G3+B3:1 C#3+E3+A3:1 | D3+F3+Bb3:1 F3+Bb3:1 r:1 | r:1 Eb3+G3+Bb3:1 C#3+E3+A3:1 | D3+F3+A3:3 | D3+G3+Bb3:3 | D3+F3+A3:1 C#3+E3+A3:1 | F#3+A3+D4:2 | G3+B3+D4:2 | F#3+A3+D4:1 G#3+B3+E4:1 A3+C#4+E4:1'],
      bass: ['bassviol', 1, 0.94, 'D2:1 A2:1.5 G2:.5 | B2:2 A2:1 | Bb2:2 A2:1 | F2:1 G2:1.5 E2:.5 | A2:2 A2:1 | D2:.5 D2:.5 A2:.5 A2:.5 D3:.5 A2:.3 r:.2 | r:1 G2:1 A2:1 | D2:.5 D2:.5 Bb2:.5 Bb2:.5 D3:.5 Bb2:.3 r:.2 | r:1 Eb2:1 A2:1 | D2:1 A2:1.5 G2:.5 | Bb2:1.5 A2:.5 G2:1 | F2:1 E2:1 | D2:1 D3:1 | G2:1 G3:1 | A2:1 E2:1 A2:1'],
      ground: ['bass', 0.7, 1, 'D2:1 A2:1.5 G2:.5 | B2:2 A2:1 | Bb2:2 A2:1 | F2:1 G2:1.5 E2:.5 | A2:2 A2:1 | D2:1 A2:1 r:1 | r:1 G2:1 A2:1 | D2:1 Bb2:1 r:1 | r:1 Eb2:1 A2:1 | D2:1 A2:1.5 G2:.5 | Bb2:1.5 A2:.5 G2:1 | F2:1 E2:1 | D2:1 D3:1 | G2:1 G3:1 | A2:1 E2:1 A2:1'],
      drum: ['drum', 0.62, 1, `${times(5, 'low:1 r:1.5 soft:.5 |')} low:.5 soft:.5 low:.5 soft:.5 r:1 | r:1 low:1 r:1 | low:.5 soft:.5 low:.5 soft:.5 r:1 | r:1 low:1 r:1 | low:1 r:2 | low:1.5 r:.5 soft:1 | r:2 | low:1 soft:1 | low:1 soft:1 | low:1 soft:1 r:1`],
    },
  },
  // A march for something very small. A music box alone, then one more player in every shot. A major, A minor for Cockle.
  pawn: {
    shots: [4, 4, 4, 4, 6, 6, 8, 8], bars: [2], dyn: [1.1, 1, 0.95, 0.95, 1.05, 1.05, 1, 1.05],
    chords: 'A:2 | D:1 A:1 | A:1 Bm:1 | E:2 | Am:2 | F:1 Am:1 | E:2 | E:2 | A:2 | A:2 | E:1 A:1 | Am:2 | Am:2 | E:1 Am:1 | A:2 | A:2 | Bm:2 | E:2 | A:2 | D:2 | E7:2 | A7:2',
    parts: {
      bed: ['viol', 0.3, 1, `${times(8, 'r:2 |')} r:2 | A3:2 | r:2 | r:2 | A3:2 | r:2 | ${times(8, 'r:2 |')}`],
      melody: ['box', 1, 1, 'A5:1 E6:.75 D6:.25 | F#6:1 E6:1 | C#6:1 D6:.75 B5:.25 | E6:1.5 r:.5 | A5:1 E6:.75 D6:.25 | F6:1 E6:.25 E6:.25 E6:.25 E6:.25 | r:1 E5:.5 F#5:.5 | G#5:.5 A5:.5 B5:.5 r:.5 | C#6:.5 D6:.5 E6:.5 F#6:.5 | r:1.5 E6:.5 | C#6:.5 B5:.5 A5:1 | C6:.5 D6:.5 E6:.5 F6:.5 | r:1.5 E6:.5 | C6:.5 B5:.5 A5:1 | E6:.5 D#6:.5 E6:.5 D#6:.5 | E6:1 r:1 | D6:.5 C#6:.5 B5:.5 A5:.5 | G#5:.5 r:.5 E5:1 | A5:.5 C#6:.5 E6:1 | A5:.5 D6:.5 F#6:1 | E6:.5 D6:.5 C#6:.5 B5:.5 | A5:1 r:1'],
      descant: ['recorder', 0.45, 0.9, `${times(18, 'r:2 |')} C#5:1 E5:1 | D5:1 F#5:1 | G#5:1 E5:1 | E5:.5 F#5:.5 G5:1`],
      inner: ['lute', 0.55, 0.7, ['- -', '- -', 'C#4+E4 D4+F#4', 'B3+E4 B3+E4', 'C4+E4 C4+E4', 'A3+C4 C4+E4', 'B3+E4 B3+E4', 'B3+G#4 -', 'C#4+E4 C#4+E4', '- C#4+E4', 'B3+E4 C#4+E4', 'C4+E4 C4+E4', '- C4+E4', 'B3+E4 C4+E4', 'C#4+E4 C#4+E4', 'C#4+E4 -', 'B3+D4 B3+D4', 'B3+E4 G#3+E4', 'C#4+E4 C#4+E4', 'D4+F#4 D4+F#4', 'B3+E4 B3+E4', 'C#4+E4 C#4+G4'].map(off).join(' | ')],
      bass: ['bass', 0.8, 0.8, 'r:2 | r:2 | A2:1 D3:1 | E3:1 E2:1 | A2:1 C3:1 | F3:1 A2:1 | E3:1 E3:1 | E3:1 G#2:1 | A2:1 C#3:1 | r:1.5 A2:.5 | E3:1 A2:1 | A2:1 C3:1 | r:1.5 A2:.5 | E3:1 A2:1 | A2:1 E3:1 | A2:1 r:1 | B2:1 D3:1 | E3:1 G#2:1 | A2:1 C#3:1 | D3:1 A2:1 | E3:1 G#2:1 | A2:1 A2:1'],
      tenor: ['viol', 0.4, 0.95, `${times(4, 'r:2 |')} E3:2 | F3:1 E3:1 | ${times(12, 'r:2 |')} E3:2 | F#3:2 | G#3:2 | A3:1 C#4:1`],
      taps: ['wood', 0.3, 1, `${times(6, 'lo:1 hi:1 |')} lo:1 r:1 | r:2 | lo:.5 hi:.5 lo:.5 hi:.5 | r:2 | lo:1 hi:1 | lo:.5 hi:.5 lo:.5 hi:.5 | r:2 | lo:1 hi:1 | r:2 | r:2 | r:2 | lo:1 r:1 | ${times(4, 'lo:1 hi:1 |')}`],
      drum: ['drum', 0.36, 1, `${times(6, 'r:2 |')} tak:.5 tak:.5 tak:.5 tak:.5 | tak:1 r:1 | tak:1 tak:1 | r:2 | soft:1 tak:1 | tak:1 tak:1 | r:2 | soft:1 tak:1 | r:2 | r:2 | r:2 | soft:2 | soft:1 tak:.5 tak:.5 | soft:1 tak:.5 tak:.5 | soft:1 tak:.5 tak:.5 | low:.5 tak:.5 tak:.5 tak:.5`],
    },
  },
  // All sixteen, everybody plays: the first half of the theme again, now as a march in D.
  parade: {
    shots: [12], bars: [2], dyn: [1.1],
    chords: 'D:2 | G:1 D:1 | Bm:.5 Em:1 A7:.5 | A:2 | G:2 | A7:2',
    parts: {
      melody: ['recorder', 0.9, 0.95, 'D5:1 A5:.75 G5:.25 | B5:1 A5:1 | F#5:.5 G5:1 E5:.5 | A5:2 | G5:.5 A5:.5 B5:1 | A5:.5 G5:.5 E5:1'],
      double: ['dulcimer', 0.8, 1.2, 'D4:1 A4:.75 G4:.25 | B4:1 A4:1 | F#4:.5 G4:1 E4:.5 | A4:1 C#5:.5 E5:.5 | G4:.5 A4:.5 B4:1 | A4:.5 G4:.5 E4:1'],
      box: ['box', 0.6, 1, 'D6:1 A6:.75 G6:.25 | B6:1 A6:1 | F#6:.5 G6:1 E6:.5 | A6:.5 E6:.5 C#6:.5 E6:.5 | D6:1 G6:1 | E6:.5 C#6:.5 E6:1'],
      inner: ['lute', 0.62, 0.9, ['A3+F#4 A3+F#4', 'B3+D4 A3+D4', 'B3+E4 G3+C#4', 'C#4+E4 C#4+E4', 'B3+D4 D4+G4', 'C#4+G4 C#4+G4'].map(off).join(' | ')],
      tenor: ['viol', 0.6, 1, 'F#3:2 | G3:1 A3:1 | B3:.5 B3:1 C#4:.5 | C#4:2 | D4:2 | C#4:1 G3:1'],
      low: ['bassviol', 0.6, 0.9, 'D2:2 | G2:1 F#2:1 | B2:.5 E2:1 C#3:.5 | A2:2 | B2:1 G2:1 | A2:1 C#3:1'],
      bass: ['bass', 0.85, 0.8, 'D3:1 D3:1 | G2:1 F#2:1 | B2:.5 E3:1 C#3:.5 | A2:1 A2:1 | B2:1 G2:1 | A2:1 C#3:1'],
      drum: ['drum', 0.62, 1, `${times(4, 'low:1 soft:.5 tak:.5 |')} low:.5 tak:.5 soft:.5 tak:.5 | low:.5 soft:.5 soft:.5 soft:.5`],
      taps: ['wood', 0.24, 1, times(6, 'lo:.5 hi:.5 lo:.5 hi:.5 |')],
    },
  },
  // The answer to the opening: the second half of the theme, then home to D. beats: seconds for each beat, broadening into the last chord.
  ending: {
    shots: [12], bars: [3], dyn: [1.12], beats: [0.4, 0.41, 0.42, 0.43, 0.44, 0.46, 0.49, 0.53, 0.61],
    chords: 'D:2 D7:1 | G:2 A:1 | Em:1 A7:2 | D:3',
    parts: {
      melody: ['recorder', 0.95, 1, 'D5:1 A5:1.5 G5:.5 | B5:1 D6:1.5 C#6:.5 | B5:1 G5:1 E5:.5 C#5:.5 | D5:2.4 r:.6'],
      double: ['viol', 0.75, 1, 'D4:1 A4:1.5 G4:.5 | B4:1 D5:1.5 C#5:.5 | B4:1 G4:1 E4:.5 C#4:.5 | D4:2.8 r:.2'],
      inner: ['lute', 0.72, 2.5, 'A3:.5 D4:.5 F#4:.5 D4:.5 A3:.5 D4:.5 | B3:.5 D4:.5 G4:.5 D4:.5 A3:.5 E4:.5 | B3:.5 E4:.5 G3:.5 C#4:.5 E4:.5 G4:.5 | D3+A3+D4+F#4:3'],
      tenor: ['viol', 0.42, 1, 'F#3:3 | G3:2 E3:1 | G3:3 | F#3:2.8 r:.2'],
      low: ['bassviol', 0.62, 1, 'D3:2 C3:1 | B2:1 G2:1 A2:1 | G2:1 A2:2 | D2:2.8 r:.2'],
      bass: ['bass', 0.85, 1.5, 'D3:2 C3:1 | B2:1 G2:1 A2:1 | G2:1 A2:2 | D2:3'],
      box: ['box', 0.42, 1, 'r:3 | r:3 | r:3 | r:.5 D6:.5 A6:2'],
      drum: ['drum', 0.5, 1, 'low:2 soft:1 | low:1 soft:2 | soft:1 soft:2 | low:3'],
    },
  },
};

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (s) => STEP[s[0]] + (s.includes('#') ? 1 : 0) - (s.slice(1).includes('b') ? 1 : 0) + 12 * (Number(s.at(-1)) + 1);
export const hertz = (m) => 440 * 2 ** ((m - 69) / 12);

/** Reads one line of the score and checks that its bar lines are where they belong. */
function read(text, bars, unit, total, where) {
  const out = []; let at = 0, bar = 0, edge = 0;
  for (const word of text.trim().split(/\s+/)) {
    if (word === '|') { edge += bars[Math.min(bar++, bars.length - 1)]; if (Math.abs(at * unit - edge) > 1e-6) throw new Error(`${where}: bar ${bar} is ${at * unit - edge} beats off`); continue; }
    const [name, n] = word.split(':'); if (name !== 'r') out.push({ name, beat: at * unit, beats: n * unit }); at += Number(n);
  }
  if (Math.abs(at * unit - total) > 1e-6) throw new Error(`${where}: ${at * unit} beats instead of ${total}`);
  return out;
}

/** Beat to seconds: passes through every anchor, with a tempo that never jumps. */
function tempo(beats, secs) {
  const n = beats.length, v = beats.slice(1).map((b, i) => (secs[i + 1] - secs[i]) / (b - beats[i])), m = beats.map((_, i) => (i === 0 ? v[0] : i === n - 1 ? v[n - 2] : 2 / (1 / v[i - 1] + 1 / v[i])));
  return (b) => { if (b >= beats[n - 1]) return secs[n - 1] + (b - beats[n - 1]) * m[n - 1]; let i = 0; while (i < n - 2 && b >= beats[i + 1]) i++; const h = beats[i + 1] - beats[i], u = (b - beats[i]) / h, w = 1 - u; return secs[i] * (1 + 2 * u) * w * w + h * m[i] * u * w * w + secs[i + 1] * u * u * (3 - 2 * u) - h * m[i + 1] * u * u * w; };
}

/** Everything that is played, in film time, before any sound is made. The checks read this too. */
export function compose(film) {
  const notes = [], sections = [], hits = [...(film.hits ?? [])];
  if (!film.hits) for (const s of film.shots) if (s.action === 'attack') hits.push(s.start + s.actors.find((a) => a.act?.struckBy).act.from);
  for (const [name, S] of Object.entries(SCORE)) {
    const shots = film.shots.filter((s) => (s.kind === 'action' ? s.type === name : s.kind === name)), unit = S.unit ?? 1, ends = [0]; for (const n of S.shots) ends.push(ends.at(-1) + n);
    if (shots.length !== S.shots.length) throw new Error(`${name}: the score has ${S.shots.length} shots, the film ${shots.length}`);
    let time; if (S.beats) { const b = [0], t = [shots[0].start], k = shots[0].length / 5.8; for (const d of S.beats) { b.push(b.length); t.push(t.at(-1) + d * k); } time = tempo(b, t); } else time = tempo(ends, [...shots.map((s) => s.start), shots.at(-1).end]);
    const total = ends.at(-1), barAt = [0]; while (barAt.at(-1) < total - 1e-6) barAt.push(barAt.at(-1) + S.bars[Math.min(barAt.length - 1, S.bars.length - 1)]);
    const chords = read(S.chords, S.bars, unit, total, `${name} chords`).map((c) => ({ ...c, t: time(c.beat) })); sections.push({ name, shots, ends, time, total, bars: barAt, chords });
    Object.entries(S.parts).forEach(([part, [inst, gain, hold, text]], pi) => {
      const random = rng(name.length * 977 + name.charCodeAt(0) * 131 + pi * 7919 + 5); let drift = 0;
      for (const w of read(text, S.bars, unit, total, `${name} ${part}`)) {
        const k = Math.min(shots.length - 1, ends.findLastIndex((e) => w.beat >= e - 1e-6)), shot = shots[k], t0 = time(w.beat), strong = barAt.some((b) => Math.abs(b - w.beat) < 1e-6), onBeat = Math.abs(w.beat - Math.round(w.beat)) < 1e-6;
        // A player: slowly wandering ahead and behind, plus a little scatter. Downbeats are held together.
        drift = 0.8 * drift + (random() - 0.5) * 0.006; const late = (drift + (random() + random() - 1) * 0.008) * (strong ? 0.5 : 1), solo = shot.actors && (shot.action === 'look' || shot.action === 'attack'), tide = solo && shot.actors[0].id.endsWith('8');
        const swell = 0.94 + 0.12 * Math.sin(Math.PI * Math.min(1, (w.beat - ends[k]) / S.shots[k])), vel = gain * S.dyn[k] * swell * (strong ? 1.08 : onBeat ? 1 : 0.88) * (0.93 + 0.14 * random());
        const len = time(w.beat + w.beats) - t0, names = w.name.split('+');
        names.forEach((n, i) => notes.push({ section: name, part, inst, name: n, midi: /\d$/.test(n) ? midi(n) : null, beat: w.beat, beats: w.beats, score: t0, t: Math.max(0.005, t0 + late + (names.length > 2 ? i * 0.022 : i * 0.006)), dur: len * hold, vel: vel * (names.length > 1 ? 0.72 : 1), bright: tide ? 0.6 : solo ? 1.2 : 1, tide, seed: Math.floor(random() * 1e9), strong }));
      }
    });
  }
  return { notes, sections, hits };
}

// ---------- the instruments. Each one adds a note into dst, from sample i0.
/** Plucked string: a loop of string that loses its high end on every trip. Tuned exactly, filter and fraction included. */
function pluck(dst, i0, f, dur, vel, { seed, spot = 0.2, bright = 1, ring = 2, soft = 0.45, noise = 0.18, course = 0 }) {
  const random = rng(seed);
  for (let q = 0; q < (course ? 2 : 1); q++) {
    const fq = f * (course ? 2 ** ((q ? course : -course) / 1200) : 1), w = 2 * Math.PI * fq / SR, T = ring * Math.min(1.5, (220 / fq) ** 0.5), s = Math.min(0.5, soft / bright), P = SR / fq;
    const mag = Math.sqrt(1 - 2 * s * (1 - s) * (1 - Math.cos(w))), g = Math.min(0.99995, 10 ** (-3 / (fq * T)) / mag), D = P - Math.atan2(s * Math.sin(w), 1 - s + s * Math.cos(w)) / w, N = Math.floor(D - 0.3), d = D - N, a = Math.sin((1 - d) * w / 2) / Math.sin((1 + d) * w / 2);
    const line = new Float32Array(N), cut = Math.max(2, spot * N), lp = Math.min(0.9, 0.16 + 0.34 * bright * (0.5 + 0.5 * Math.min(1, vel))); let y = 0, mean = 0, sq = 0;
    for (let i = 0; i < N; i++) line[i] = (i < cut ? 1 : -spot / (1 - spot)) + noise * 2 * (random() - 0.5);
    for (let r = 0; r < 4; r++) for (let i = 0; i < N; i++) { y += lp * (line[i] - y); if (r > 1) line[i] = y; } // the width of the finger
    for (const v of line) mean += v / N; for (let i = 0; i < N; i++) { line[i] -= mean; sq += line[i] ** 2 / N; } const k = vel * 0.25 / Math.sqrt(sq) / (course ? 1.5 : 1);
    const len = Math.min(dst.length - i0, Math.ceil(Math.min(dur + 0.35, T * 1.1) * SR)), hold = dur * SR, fade = 0.08 * SR, on = 0.0015 * SR; let p = 0, x1 = 0, u1 = 0, v1 = 0, damp = 1;
    for (let i = 0; i < len; i++) {
      const x = line[p], u = g * ((1 - s) * x + s * x1); x1 = x; const v = a * u + u1 - a * v1; u1 = u; v1 = v; line[p] = v; if (++p === N) p = 0;
      if (i > hold) damp *= 1 - 1 / fade; const left = len - i; dst[i0 + i] += x * k * damp * (i < on ? i / on : 1) * (left < 480 ? left / 480 : 1);
    }
  }
}

/** One turn of a waveform from its overtones, kept below 16 kHz. */
const SIZE = 2048;
function wave(f, amp) { const t = new Float32Array(SIZE + 1), top = Math.min(48, Math.floor(16000 / f)); for (let n = 1; n <= top; n++) { const a = amp(n); if (Math.abs(a) < 1e-4) continue; const c = 2 * Math.cos(2 * Math.PI * n / SIZE); let s1 = Math.sin(-2 * Math.PI * n / SIZE), s2 = Math.sin(-4 * Math.PI * n / SIZE); for (let i = 0; i <= SIZE; i++) { const s = c * s1 - s2; s2 = s1; s1 = s; t[i] += a * s; } } return t; }

/** Bowed string: the bow drags and lets go once per turn (a sawtooth at the bridge), with rosin noise at the slip and a hand on the string. */
function bow(dst, i0, f, dur, vel, { seed, bright = 1, spot = 0.13 }) {
  const random = rng(seed), tilt = 2200 * bright, shape = (n, lim) => Math.sin(Math.PI * n * spot) / (n * n * spot * Math.PI) * 2.2 / (1 + (n * f / lim) ** 2), dark = wave(f, (n) => shape(n, tilt * 0.5)), full = wave(f, (n) => shape(n, tilt));
  const up = Math.min(0.1, dur * 0.3) * SR, down = 0.11 * SR, hold = dur * SR, len = Math.min(dst.length - i0, Math.ceil(hold + down)), rate = 5 + random() * 0.7, deep = 7 / 1200 * Math.LN2; let ph = random(), wob = random() * 6.28, slow = 0, n1 = 0;
  for (let i = 0; i < len; i++) {
    const s = i / SR; slow += 0.0004 * ((random() - 0.5) * 2 - slow); wob += 2 * Math.PI * rate / SR; const vib = Math.min(1, Math.max(0, (s - 0.22) / 0.35)) * deep * Math.sin(wob);
    ph += f * (1 + vib + slow * 0.02) / SR; if (ph >= 1) ph -= 1; const q = ph * SIZE, j = q | 0, r = q - j, D = dark[j] + (dark[j + 1] - dark[j]) * r, F = full[j] + (full[j + 1] - full[j]) * r;
    const a = i < up ? Math.sin(Math.PI / 2 * i / up) ** 2 : 1, z = i > hold ? Math.cos(Math.PI / 2 * Math.min(1, (i - hold) / down)) ** 2 : 1, press = Math.min(1, 0.35 + 0.75 * a * (0.75 + 0.25 * Math.sin(Math.PI * Math.min(1, i / hold)))); n1 += 0.25 * (random() - 0.5 - n1);
    dst[i0 + i] += vel * 0.32 * a * z * (D * (1 - press) + F * press + n1 * 0.16 * (0.3 + (ph < 0.12 ? 1 : 0)) * (1 + 1.5 * (1 - a)));
  }
}

/** Wooden recorder: a nearly pure column of air, breath through the same resonance, a small chiff as the note speaks. */
function blow(dst, i0, f, dur, vel, { seed, bright = 1 }) {
  const random = rng(seed), b = 0.7 + 0.3 * bright, w0 = wave(f, (n) => [0, 1, 0.06, 0.13, 0.015, 0.02][n] ?? 0), w1 = wave(f, (n) => ([0, 1, 0.14 * b, 0.3 * b, 0.05 * b, 0.1 * b, 0.02, 0.03 * b][n] ?? 0));
  const up = 0.045 * SR, down = 0.07 * SR, hold = Math.max(up, (dur - 0.02) * SR), len = Math.min(dst.length - i0, Math.ceil(hold + down)), R = 0.992, c1 = 2 * R * Math.cos(2 * Math.PI * f / SR), c3 = 2 * R * Math.cos(2 * Math.PI * Math.min(15000, f * 3.02) / SR); let ph = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0, wob = random() * 6, slow = 0;
  for (let i = 0; i < len; i++) {
    const s = i / SR, a = i < up ? Math.sin(Math.PI / 2 * i / up) ** 2 : 1, z = i > hold ? Math.cos(Math.PI / 2 * Math.min(1, (i - hold) / down)) ** 2 : 1, late = Math.min(1, Math.max(0, (s - 0.25) / 0.4)); wob += 2 * Math.PI * 4.7 / SR; slow += 0.0005 * (random() * 2 - 1 - slow); const v = Math.sin(wob) * late;
    ph += f * (1 + 0.0018 * v + 0.012 * slow - 0.004 * (1 - a)) / SR; if (ph >= 1) ph -= 1; const q = ph * SIZE, j = q | 0, r = q - j, n = random() - 0.5, x1 = n * 0.02 + c1 * a1 - R * R * a2, x3 = n * 0.02 + c3 * b1 - R * R * b2; a2 = a1; a1 = x1; b2 = b1; b1 = x3;
    const push = a * (0.62 + 0.09 * v), chiff = Math.exp(-s / 0.022) * Math.min(1, i / 60);
    dst[i0 + i] += vel * 0.3 * z * (a * (1 + 0.07 * v) * ((w0[j] + (w0[j + 1] - w0[j]) * r) * (1 - push) + (w1[j] + (w1[j + 1] - w1[j]) * r) * push) + (x1 * 0.05 + x3 * 0.025) * a + (x3 * 0.35 + n * 0.12) * chiff);
  }
}

/** Struck things: a handful of decaying partials. modes: [hertz, level, seconds to fade by 60 dB]. */
function strike(dst, i0, vel, modes, { seed, noise = 0, noiseTime = 0.01, bend = 0, on = 24 }) {
  const random = rng(seed), kb = Math.exp(-1 / (0.035 * SR));
  for (const [f, a, t60] of modes) {
    if (f > 18000) continue; const len = Math.min(dst.length - i0, Math.ceil(t60 * 1.15 * SR)), k = 10 ** (-3 / (t60 * SR)), dp = 2 * Math.PI * f / SR; let ph = 0, e = a * vel, sharp = bend;
    for (let i = 0; i < len; i++) { ph += dp * (1 + sharp); sharp *= kb; const left = len - i; dst[i0 + i] += Math.sin(ph) * e * (i < on ? i / on : 1) * (left < 200 ? left / 200 : 1); e *= k; }
  }
  if (noise) { const len = Math.min(dst.length - i0, Math.ceil(noiseTime * 7 * SR)); let y = 0; for (let i = 0; i < len; i++) { y += 0.35 * (random() - 0.5 - y); dst[i0 + i] += y * noise * vel * Math.exp(-i / (noiseTime * SR)) * Math.min(1, i / 12) * Math.min(1, (len - i) / 50); } }
}
const DRUM = [1, 1.59, 2.14, 2.3, 2.65, 2.92, 3.6], EDGE = [0.12, 0.5, 0.5, 0.4, 0.45, 0.35, 0.3], MIDDLE = [1, 0.42, 0.24, 0.12, 0.12, 0.08, 0.05];
export const INSTRUMENTS = {
  lute: (d, i, f, n) => pluck(d, i, f, n.dur + 0.25, n.vel, { seed: n.seed, bright: n.bright, spot: 0.17, ring: 2.1, soft: 0.22, course: f > 130 ? 0.8 : 0 }),
  dulcimer: (d, i, f, n) => pluck(d, i, f, n.dur + 0.15, n.vel, { seed: n.seed, bright: n.bright * 1.7, spot: 0.09, ring: 2.4, soft: 0.2, noise: 0.1, course: 1.2 }),
  bass: (d, i, f, n) => pluck(d, i, f, n.dur + 0.08, n.vel * 1.25, { seed: n.seed, bright: n.bright * 0.75, spot: 0.27, ring: 2.2, soft: 0.28, noise: 0.08 }),
  viol: (d, i, f, n) => bow(d, i, f, n.dur, n.vel, { seed: n.seed, bright: n.bright }),
  bassviol: (d, i, f, n) => bow(d, i, f, n.dur, n.vel * 1.1, { seed: n.seed, bright: n.bright * 0.6, spot: 0.16 }),
  recorder: (d, i, f, n) => blow(d, i, f, n.dur, n.vel, { seed: n.seed, bright: n.bright }),
  box: (d, i, f, n) => strike(d, i, n.vel * 0.26, [[f, 1, 1.7 * (880 / f) ** 0.4], [f * 2.003, 0.1, 0.5], [f * 6.27, 0.13 * n.bright, 0.11], [f * 17.55, 0.03, 0.03]], { seed: n.seed, noise: 0.5, noiseTime: 0.002 }),
  drum: (d, i, _, n) => {
    const r = rng(n.seed), deep = n.name === 'low', edge = n.name === 'tak', f0 = (deep ? 76 : 98) * (0.99 + 0.02 * r()), modes = DRUM.map((m, k) => [f0 * m * (edge ? 2 : 1), (edge ? EDGE : MIDDLE)[k] * (0.8 + 0.4 * r()), (edge ? 0.16 : deep ? 0.75 : 0.45) / (1 + k * 0.35)]);
    strike(d, i, n.vel * (edge ? 0.4 : deep ? 0.75 : 0.5), modes, { seed: n.seed + 1, noise: edge ? 1.6 : 0.6, noiseTime: edge ? 0.008 : 0.012, bend: edge ? 0.01 : 0.06, on: edge ? 24 : 70 });
  },
  wood: (d, i, _, n) => { const r = rng(n.seed), f0 = (n.name === 'hi' ? 910 : 640) * (0.985 + 0.03 * r()); strike(d, i, n.vel * 0.6, [[f0, 1, 0.09], [f0 * 2.57, 0.4, 0.05], [f0 * 4.8, 0.15, 0.025]], { seed: n.seed + 1, noise: 0.7, noiseTime: 0.003 }); },
};

/** Where each player sits, how early it moves to speak on time, and the body of the instrument: how much of the bare string is heard, and its wood [hertz, Q, level]. */
export const PLACE = {
  lute: { pan: -0.48, level: 1.05, send: 0.24, dry: 0.75, body: [[118, 5, 0.35], [215, 6, 0.4], [405, 5, 0.35], [760, 4, 0.25], [1700, 3, 0.2]] },
  dulcimer: { pan: 0.48, level: 0.84, send: 0.28, dry: 0.8, body: [[190, 4, 0.3], [470, 4, 0.3], [980, 3, 0.25], [2400, 2, 0.25]] },
  bass: { pan: -0.04, level: 0.8, send: 0.12, dry: 0.8, body: [[92, 4, 0.35], [180, 4, 0.35], [330, 4, 0.2]] },
  viol: { early: 0.035, pan: 0.3, level: 0.36, send: 0.32, dry: 0.5, body: [[150, 5, 0.35], [280, 5, 0.6], [460, 5, 0.6], [820, 4, 0.4], [1250, 3, 0.3], [2600, 2, 0.35]] },
  bassviol: { early: 0.035, pan: 0.06, level: 0.36, send: 0.18, dry: 0.6, body: [[88, 4, 0.4], [165, 4, 0.5], [240, 4, 0.5], [430, 4, 0.4], [900, 3, 0.3]] },
  recorder: { early: 0.012, pan: -0.22, level: 0.7, send: 0.4, dry: 1, body: [] },
  box: { pan: 0.4, level: 1.15, send: 0.35, dry: 0.85, body: [[620, 3, 0.25], [1500, 2, 0.2]] },
  drum: { pan: 0.02, level: 1.2, send: 0.22, dry: 1, body: [] },
  wood: { pan: -0.5, level: 1.5, send: 0.3, dry: 1, body: [] },
};
function body(x, { dry, body: modes }) {
  if (!modes.length) return x; const y = x.map((v) => v * dry);
  for (const [f, Q, g] of modes) { const w = 2 * Math.PI * f / SR, al = Math.sin(w) / (2 * Q), n = 1 + al, b = al / n * g * 2, a1 = 2 * Math.cos(w) / n, a2 = (1 - al) / n; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], o = b * (v - x2) + a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] += o; } }
  return y;
}

/** A small wooden room: eight delays that feed each other and lose their high end. Adds into left and right. */
function reverb(input, left, right, seconds = 1.25) {
  const L = [1423, 1777, 2063, 2371, 2731, 3089, 3467, 3907], lines = L.map((n) => new Float32Array(n)), at = L.map(() => 0), low = new Float64Array(8), gain = L.map((n) => 10 ** (-3 * n / (seconds * SR))), out = new Float64Array(8), pre = 620; let hp = 0;
  for (let i = 0; i < input.length; i++) {
    let sum = 0; for (let k = 0; k < 8; k++) { low[k] += 0.42 * (lines[k][at[k]] - low[k]); out[k] = low[k] * gain[k]; sum += out[k]; }
    const x = i >= pre ? input[i - pre] : 0; hp += 0.02 * (x - hp); const v = x - hp; sum *= 0.25;
    for (let k = 0; k < 8; k++) { lines[k][at[k]] = out[k] - sum + v * (k & 1 ? -0.35 : 0.35); if (++at[k] === L[k]) at[k] = 0; }
    left[i] += out[0] - out[1] + 0.7 * (out[4] - out[5]) + 0.4 * out[2]; right[i] += out[2] - out[3] + 0.7 * (out[6] - out[7]) + 0.4 * out[0];
  }
}

/** The whole score, exactly as long as the film: [left, right]. */
export function renderMusic(film) {
  const size = Math.round(film.duration * SR), { notes, hits } = compose(film), left = new Float32Array(size), right = new Float32Array(size), send = new Float32Array(size), space = new Float32Array(size).fill(1), ease = (x) => { const q = Math.min(1, Math.max(0, x)); return q * q * (3 - 2 * q); };
  // The players step back around every blow.
  for (const h of hits) for (let i = Math.round((h - 0.2) * SR); i < (h + 0.95) * SR && i < size; i++) { const s = i / SR - h; space[i] = Math.min(space[i], 1 - 0.55 * ease((s + 0.2) / 0.18) * (1 - ease((s - 0.4) / 0.5))); }
  for (const [name, P] of Object.entries(PLACE)) {
    const bus = new Float32Array(size); for (const n of notes) if (n.inst === name) { const i0 = Math.max(0, Math.round((n.t - (P.early ?? 0)) * SR)); if (i0 < size) INSTRUMENTS[name](bus, i0, n.midi === null ? 0 : hertz(n.midi), n); }
    const x = body(bus, P), a = (P.pan + 1) * Math.PI / 4, gl = Math.cos(a) * P.level * Math.SQRT2, gr = Math.sin(a) * P.level * Math.SQRT2;
    for (let i = 0; i < size; i++) { const v = x[i] * space[i]; left[i] += v * gl; right[i] += v * gr; send[i] += v * P.send * P.level; }
  }
  reverb(send, left, right);
  let peak = 0;
  for (const c of [left, right]) { // two gentle high passes at 24 Hz, and the fade with the picture
    let x1 = 0, y = 0, z1 = 0, z = 0; const k = 1 - 2 * Math.PI * 24 / SR;
    for (let i = 0; i < size; i++) { y = c[i] - x1 + k * y; x1 = c[i]; z = y - z1 + k * z; z1 = y; c[i] = z * Math.min(1, i / 480) * (1 - ease((i / SR - (film.duration - 1.15)) / 1.13)); peak = Math.max(peak, Math.abs(c[i])); }
  }
  for (const c of [left, right]) for (let i = 0; i < size; i++) c[i] *= 0.78 / peak;
  return [left, right];
}
