// The showcase film. A short, complete game from the starting position, every move legal:
// 1. e4 e5  2. Bc4 Nc6  3. Qh5 Nf6  4. Qxf7 mate.
// Coordinates are world units: file a is x = -3.5, h is 3.5; rank 1 is z = 3.5, rank 8 is -3.5.
import { smoother } from '../math.js';
const linear = (t) => t;

export const SHOWCASE = {
  duration: 32,
  beats: [
    { at: 5.4, act: 'celebrate', on: 'a1', max: 2.2 },
    { at: 8.0, move: 'e2e4', max: 1.9 },
    { at: 10.5, move: 'e7e5', max: 1.9 },
    { at: 13.0, move: 'f1c4', max: 2.1 },
    { at: 15.6, move: 'b8c6', max: 1.9 },
    { at: 18.0, move: 'd1h5', max: 2.4 },
    { at: 20.9, move: 'g8f6', max: 1.9 },
    { at: 23.4, move: 'h5f7', max: 2.2, knock: [1, -1] },
    { at: 26.6, act: 'captured', on: 'e8', to: [0, 0.5], max: 3 },
    { at: 28.6, act: 'celebrate', on: 'd1', max: 2.8 },
  ],
  focus: [{ at: 26.2, point: [0.5, 1.6, -3.5] }, { at: 27.4, point: [0.5, 0.4, -2.2] }],
  shots: [
    { at: 0, from: { p: [6.6, 5.0, 10.6], look: [0, 0.3, 0], fov: 32 }, to: { p: [3.0, 2.7, 7.6], look: [0, 0.6, -0.4], fov: 32 }, ease: smoother },
    { at: 4.2, from: { p: [-3.9, 1.75, 1.55], look: [-3.45, 0.75, 3.5], fov: 38, aperture: 0.016 }, to: { p: [-0.5, 1.95, 1.35], look: [-0.05, 1.05, 3.5] }, ease: smoother },
    { at: 7.5, from: { p: [2.7, 0.95, -1.5], look: [0.5, 0.6, 2.2], fov: 30, aperture: 0.02 }, to: { p: [2.6, 0.9, -1.75], look: [0.5, 0.5, 0.6] }, follow: 0.5 },
    { at: 10.1, from: { p: [-0.9, 1.2, 2.3], look: [0.5, 0.6, -2.0], fov: 30, aperture: 0.02 }, to: { p: [-1.1, 1.0, 1.9], look: [0.5, 0.55, -0.6] }, follow: 0.4 },
    { at: 12.6, from: { p: [-3.3, 1.5, -1.9], look: [1.0, 0.9, 3.0], fov: 32, aperture: 0.02 }, to: { p: [-3.5, 1.4, -2.0], look: [-1.5, 0.85, 0.5] }, follow: 0.6 },
    { at: 15.2, from: { p: [-4.5, 1.3, 2.3], look: [-2.4, 0.95, -3.0], fov: 36, aperture: 0.02 }, to: { p: [-4.2, 1.2, 2.2], look: [-1.5, 0.85, -1.5] }, follow: 0.4 },
    { at: 17.6, from: { p: [0.4, 1.75, -1.7], look: [-0.4, 1.0, 3.4], fov: 34, aperture: 0.02 }, to: { p: [0.2, 1.6, -1.9], look: [3.5, 0.95, -0.5] }, follow: 0.7 },
    { at: 20.5, from: { p: [3.9, 1.9, 3.5], look: [2.1, 0.95, -2.6], fov: 35, aperture: 0.02 }, to: { p: [3.7, 1.8, 3.3], look: [1.9, 0.9, -2.0] } },
    { at: 23.0, from: { p: [-1.0, 2.3, -1.2], look: [2.4, 0.8, -1.3], fov: 36, aperture: 0.014 }, to: { p: [-0.85, 2.25, -1.25], look: [1.7, 0.8, -2.4], fov: 38 } },
    { at: 26.0, from: { p: [-0.3, 1.75, 0.7], look: [0.6, 1.1, -3.3], fov: 32, aperture: 0.02 }, to: { p: [-0.5, 1.9, 0.9], look: [0.8, 0.7, -2.9] }, ease: linear },
    { at: 29.2, from: { p: [3.2, 2.5, 3.4], look: [1.0, 0.8, -2.4], fov: 32 }, to: { p: [6.4, 5.0, 9.8], look: [0.2, 0.2, -0.4] }, ease: smoother },
  ],
  captions: [
    { at: 0.6, until: 4.2, text: 'Dusk in the mapmaker’s workshop. Two courts face each other.' },
    { at: 4.6, until: 7.5, text: 'The Hearth Court is ready, and its rook will not be moved.' },
    { at: 7.8, until: 10.1, text: 'Pawn to e4. A brave first step.' },
    { at: 10.3, until: 12.6, text: 'Pawn to e5. The Tide Court answers.' },
    { at: 12.8, until: 15.2, text: 'Bishop to c4, along the long diagonal.' },
    { at: 15.4, until: 17.6, text: 'Knight to c6, over the front rank.' },
    { at: 17.8, until: 20.5, text: 'Queen to h5. She has seen something.' },
    { at: 20.7, until: 23.0, text: 'Knight to f6. The wrong threat.' },
    { at: 23.2, until: 26.0, text: 'Queen takes f7.' },
    { at: 26.0, until: 29.2, text: 'Checkmate. The old king has nowhere left to go.' },
    { at: 29.4, until: 32.01, text: 'The Hearth Court wins in four moves.' },
  ],
};
