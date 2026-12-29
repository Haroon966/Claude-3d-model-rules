// Shared measurements and quality presets. One unit is one board square.
export const PIECES = ['king', 'queen', 'bishop', 'knight', 'rook', 'pawn'];
export const COURTS = ['hearth', 'tide'];
export const HEIGHTS = { pawn: 1.05, rook: 1.3, knight: 1.45, bishop: 1.65, queen: 1.85, king: 2.0 };
export const BOARD_HALF = 4;        // playing field spans -4..4 in x and z, top surface at y = 0
export const BOARD_OUTER = 4.75;    // half width of the outer frame
export const BOARD_THICKNESS = 0.5; // underside of the board (feet included) sits at y = -0.5
export const TABLE_Y = -BOARD_THICKNESS; // table top

/** file 0..7 (a..h), rank 0..7 (1..8). Hearth starts on ranks 1 and 2, nearest +z. a1 is dark. */
export const squareToWorld = (file, rank) => [file - 3.5, 0, 3.5 - rank];
export const isDark = (file, rank) => (file + rank) % 2 === 0;
/** Root rotation.y so each court faces the other. */
export const COURT_YAW = { hearth: Math.PI, tide: 0 };

export const QUALITY = {
  high: { heroLod: 0, boardLod: 1, pixelRatio: 2, shadow: 2048, texture: 512, layered: true },
  medium: { heroLod: 0, boardLod: 1, pixelRatio: 1.5, shadow: 2048, texture: 512, layered: false },
  low: { heroLod: 1, boardLod: 2, pixelRatio: 1.25, shadow: 1024, texture: 256, layered: false },
};
