// What the drawing of a component is made with. Each family of them is a file
// beside this one: how each is drawn, how it looks, and what agents are told of it.

import type { Tone } from '../board.ts';

/** The inside of one, as HTML: `first` is the first line of its words, `rest` the others, `text` all of them, `width` that of its box, `height` too, and `tone` its colour. */
export type Draw = (first: string, rest: string[], text: string, width?: number, tone?: Tone, height?: number) => string;

export const escaped = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
/** How much each of these is, written after a number. */
const TIMES: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, 千: 1e3, 万: 1e4, 百万: 1e6, 千万: 1e7, 亿: 1e8, 億: 1e8, 万亿: 1e12, 兆: 1e12 };
// One blank at most stands between its pieces (the rest are taken out first), so that no run of them is tried in every way.
const AMOUNT = /^(?:约 ?|≈ ?|~ ?)?([-+−]?) ?[$¥￥€£]? ?([-−]?)((?:\d{1,3}(?:[,，]\d{3})+|\d*)(?:\.\d+)?) ?(百万|千万|万亿|[千万亿億兆]|[kmb](?![\p{L}\p{N}]))? ?(?:[%％]|(?![\p{L}°℃²³/·]*的)[\p{L}°℃²³/·]{1,6})?$/iu;
/** A number as people write one: `1,200`, `$3.5k`, `-40%`, `2.4万`, `3亿元`. Null for anything else. */
export function amount(said: string): number | null {
  const [, sign, minus, digits, times] = AMOUNT.exec(said.replace(/\s+/gu, ' ').trim()) ?? [];
  if (!digits || !/\d/u.test(digits)) return null;
  const value = Number(digits.replace(/[,，]/gu, '')) * (TIMES[times?.toLowerCase() ?? ''] ?? 1) * (/[-−]/u.test(`${sign}${minus}`) ? -1 : 1);
  return Number.isFinite(value) ? value : null;
}
/** A time of day, such as `14:50` or `9:05:30`, and not the `1:30` of a `Q1:30`. */
const CLOCK = /(?<![a-z\d.])(?:[01]?\d|2[0-4])([:：])[0-5]\d(?:\1[0-5]\d)?(?![\d%％]|[.,]\d)/giu;
/** `label: number`, by the last colon that is not the one of a time: `14:50 的错误率` has none. */
export function split(line: string): [label: string, after: string] | null {
  const times = [...line.matchAll(CLOCK)].map((found) => [found.index, found.index + found[0].length] as const);
  const at = [...line.matchAll(/[:：]/gu)].findLast(({ index }) => !times.some(([from, to]) => index > from && index < to))?.index;
  return at === undefined ? null : [line.slice(0, at).trim(), line.slice(at + 1).trim()];
}
export const lined = (lines: string[]) => lines.map(escaped).join('<br>');
/** The tone of the thing mixed into the paper it lies on. */
export const tint = (share: number) => `color-mix(in oklab, var(--wash) ${share}%, var(--raise))`;
/** Any tone at all, for a selector: `.inkboard ${TONED}>.x`. */
export const TONED = ':is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)';
