import { escaped, type Draw } from './kind.ts';
import type { Flow } from '../board.ts';

/** What has an order or a place of its own. */
export const FLOWS: Record<Flow, Draw> = {
  steps: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  timeline: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  kanban: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  quadrant: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  funnel: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
};
export const FLOWS_CSS: string[] = [];
/** What agents are told: how large each is and what it makes of its `text`. */
export const FLOWS_ABOUT = '';
