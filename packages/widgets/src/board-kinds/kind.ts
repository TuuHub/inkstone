// What the drawing of a component is made with. Each family of them is a file
// beside this one: how each is drawn, how it looks, and what agents are told of it.

/** The inside of one, as HTML: `first` is the first line of its words, `rest` the others, `text` all of them, `width` that of its box. */
export type Draw = (first: string, rest: string[], text: string, width?: number) => string;

export const escaped = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
/** How much each of these is, written after a number. */
const TIMES: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, 千: 1e3, 万: 1e4, 百万: 1e6, 千万: 1e7, 亿: 1e8, 億: 1e8, 万亿: 1e12, 兆: 1e12 };
// One blank at most stands between its pieces (the rest are taken out first), so that no run of them is tried in every way.
const AMOUNT = /^(?:约 ?|≈ ?|~ ?)?([-+−]?) ?[$¥￥€£]? ?([-−]?)((?:\d{1,3}(?:[,，]\d{3})+|\d*)(?:\.\d+)?) ?(百万|千万|万亿|[千万亿億兆]|[kmb](?![\p{L}\p{N}]))? ?(?:[%％]|[\p{L}°℃²³/·]{1,6})?$/iu;
/** A number as people write one: `1,200`, `$3.5k`, `-40%`, `2.4万`, `3亿元`. Null for anything else. */
export function amount(said: string): number | null {
  const [, sign, minus, digits, times] = AMOUNT.exec(said.replace(/\s+/gu, ' ').trim()) ?? [];
  if (!digits || !/\d/u.test(digits)) return null;
  const value = Number(digits.replace(/[,，]/gu, '')) * (TIMES[times?.toLowerCase() ?? ''] ?? 1) * (/[-−]/u.test(`${sign}${minus}`) ? -1 : 1);
  return Number.isFinite(value) ? value : null;
}
export const lined = (lines: string[]) => lines.map(escaped).join('<br>');
/** The tone of the thing mixed into the paper it lies on. */
export const tint = (share: number) => `color-mix(in oklab, var(--hue) ${share}%, var(--raise))`;
/** Any tone at all, for a selector: `.inkboard ${TONED}>.x`. */
export const TONED = ':is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)';
