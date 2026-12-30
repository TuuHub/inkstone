// A board: things on a plane and the lines between them, as a list in JSON. What is
// here needs no page and no library: how one is read, changed, brought together, and
// what differs between two. draw.ts draws one, live.ts keeps one that several change
// at once, and place/place.ts finds places for what says none.

export * from './board.ts';
export { boardChanges, wordChanges, type BoardChanges } from './changes.ts';
export { give, type Given } from './given.ts';
export { FONTS, gradientOf, isColour, SIDEWAYS, type Gradient, type Looks } from './looks.ts';
export { boardSaid, type BoardChange } from './said.ts';
