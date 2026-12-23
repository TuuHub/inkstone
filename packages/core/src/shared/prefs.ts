// How somebody likes it here: their own, wherever they sign in. What is a
// matter of this one screen, such as light or dark, stays on it instead.

import type { Font } from './model.ts';

export interface Prefs {
  /** Null as the library has it, empty for ink. */
  accent: string | null;
  /** What is there when Inkstone is opened anew. */
  opens: 'last' | 'all' | 'waiting' | 'new';

  // The list of posts.
  dense: boolean;
  covers: boolean;
  openings: boolean;
  tags: boolean;

  // Writing. Null as the library has it.
  font: Font | null;
  /** In px, and in lines to the em. */
  size: number;
  leading: number;
  width: 'narrow' | 'regular' | 'wide';
  /** Of the first line of a paragraph, by two characters. */
  indent: boolean;
  /** A little air between Han characters and Latin letters. */
  spaced: boolean;
  focus: 'off' | 'sentence' | 'paragraph';
  typewriter: boolean;
  /** How long the text is, over it. */
  count: boolean;
  spell: boolean;
  /** Curly quotes, dashes and ellipses for the straight ones typed. */
  quotes: boolean;
  /** Who a new post is by. Null for whoever comes first. */
  author: string | null;
}

export const NEW_PREFS: Prefs = {
  accent: null, opens: 'last',
  dense: false, covers: true, openings: true, tags: true,
  font: null, size: 16, leading: 1.75, width: 'regular', indent: false, spaced: true,
  focus: 'off', typewriter: false, count: true, spell: true, quotes: true, author: null,
};

export const SIZES = { least: 14, most: 22, step: 1 };
export const LEADINGS = { least: 1.4, most: 2.2, step: 0.05 };
/** How wide a line is, in ems. */
export const MEASURES: Record<Prefs['width'], number> = { narrow: 36, regular: 44, wide: 56 };

type Check = { is: string; good: (value: unknown) => boolean };
const yes: Check = { is: 'true or false', good: (value) => typeof value === 'boolean' };
const one = (...of: (string | null)[]): Check => ({ is: `one of ${of.map((each) => each ?? 'null').join(', ')}`, good: (value) => of.includes(value as string) });
const within = ({ least, most }: { least: number; most: number }): Check => ({ is: `${least} to ${most}`, good: (value) => typeof value === 'number' && value >= least && value <= most });
export const PREFS: Record<keyof Prefs, Check> = {
  accent: { is: '#rrggbb, empty for ink, or null for the library\'s', good: (value) => value === null || value === '' || /^#[\da-f]{6}$/u.test(String(value)) },
  opens: one('last', 'all', 'waiting', 'new'),
  dense: yes, covers: yes, openings: yes, tags: yes,
  font: one(null, 'sans', 'serif', 'kai', 'mono'),
  size: within(SIZES), leading: within(LEADINGS), width: one('narrow', 'regular', 'wide'), indent: yes, spaced: yes,
  focus: one('off', 'sentence', 'paragraph'), typewriter: yes, count: yes, spell: yes, quotes: yes,
  author: { is: 'the id of an author, or null', good: (value) => value === null || (typeof value === 'string' && value.length > 0 && value.length <= 40) },
};

/** What is wrong with a change to them, or nothing. */
export function prefsTrouble(set: Record<string, unknown>): string | null {
  for (const [name, value] of Object.entries(set)) {
    const check = Object.hasOwn(PREFS, name) ? PREFS[name as keyof Prefs] : null;
    if (!check) return `There is no "${name}"`;
    if (!check.good(value)) return `${name} is ${check.is}`;
  }
  return null;
}

/** As they were kept, by this version or another one: what is not known or not good is as it is for everybody. */
export function readPrefs(kept: unknown): Prefs {
  const good = Object.entries(typeof kept === 'object' && kept ? kept : {}).filter(([name, value]) => Object.hasOwn(PREFS, name) && PREFS[name as keyof Prefs].good(value));
  return { ...NEW_PREFS, ...Object.fromEntries(good) };
}
