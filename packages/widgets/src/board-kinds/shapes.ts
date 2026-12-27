import { escaped, type Draw } from './kind.ts';
import type { Shape } from '../board.ts';

/** What flows and diagrams are made of. */
export const SHAPES: Record<Shape, Draw> = {
  rect: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  rounded: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  terminal: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  ellipse: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  diamond: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  parallelogram: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  hexagon: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  cylinder: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  document: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  actor: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  note: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
};
export const SHAPES_CSS: string[] = [];
/** What agents are told: how large each is and what it makes of its `text`. */
export const SHAPES_ABOUT = '';
