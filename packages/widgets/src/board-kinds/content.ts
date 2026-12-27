import { escaped, type Draw } from './kind.ts';
import type { Content } from '../board.ts';

/** What a text holds, on a board. */
export const CONTENT: Record<Content, Draw> = {
  checklist: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  table: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  code: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  formula: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  quote: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  qr: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  image: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
};
export const CONTENT_CSS: string[] = [];
/** What agents are told: how large each is and what it makes of its `text`. */
export const CONTENT_ABOUT = '';
