// What a page and the board on it have to know alike, and which is no part of a board.

/** A letter of the Chinese ones of the site, with their marks. */
export const CHINESE = /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u;

/** What the frame is let do in which something runs that somebody wrote. */
export const SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';
