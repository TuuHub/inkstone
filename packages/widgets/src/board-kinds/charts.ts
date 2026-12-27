import { escaped, type Draw } from './kind.ts';
import type { Chart } from '../board.ts';

/** Numbers, drawn. */
export const CHARTS: Record<Chart, Draw> = {
  bars: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  trend: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  pie: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
  progress: (_first, _rest, text) => `<p>${escaped(text)}</p>`,
};
export const CHARTS_CSS: string[] = [];
/** What agents are told: how large each is and what it makes of its `text`. */
export const CHARTS_ABOUT = '';
