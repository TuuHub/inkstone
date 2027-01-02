// Where everything stands. The film is one take: one plane, and a camera over it.

/** The window of the post that goes out, as large as the app is in a window of 1280 by 800. */
export const FIRST = { x: 0, y: 0, k: 1 } as const;
/** The window of the post with the board, further off on the same plane. */
export const SECOND = { x: 2350, y: 780, k: 0.46 } as const;
/** The board within the second window, in the window's own measure. */
export const BLOCK = { x: 440, y: 402, w: 632, h: 395 } as const;
/** A board is drawn 1280 by 800 and shrunk into its block. */
export const BOARD_K = BLOCK.w / 1280;

export const inFirst = (x: number, y: number): [number, number] => [FIRST.x + x * FIRST.k, FIRST.y + y * FIRST.k];
export const inSecond = (x: number, y: number): [number, number] => [SECOND.x + x * SECOND.k, SECOND.y + y * SECOND.k];
export const inBoard = (x: number, y: number): [number, number] => inSecond(BLOCK.x + x * BOARD_K, BLOCK.y + y * BOARD_K);

/** Where everything is drawn to at the end. */
export const HEART: [number, number] = [1150, 560];
