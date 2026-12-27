// What the drawing of a component is made with. Each family of them is a file
// beside this one: how each is drawn, how it looks, and what agents are told of it.

/** The inside of one, as HTML: `first` is the first line of its words, `rest` the others, `text` all of them. */
export type Draw = (first: string, rest: string[], text: string) => string;

export const escaped = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
export const lined = (lines: string[]) => lines.map(escaped).join('<br>');
/** The tone of the thing mixed into the paper it lies on. */
export const tint = (share: number) => `color-mix(in oklab, var(--hue) ${share}%, var(--raise))`;
/** Any tone at all, for a selector: `.inkboard ${TONED}>.x`. */
export const TONED = ':is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)';
