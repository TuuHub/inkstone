// How somebody likes it here: their own, wherever they sign in. What is a
// matter of this one screen, such as light or dark, stays on it instead.

import { ownKeysTrouble, type OwnKeys } from './keys.ts';
import type { Font } from './model.ts';
import { isSetup, type PageSetup } from '../../../typst/src/setup.ts';

export const REMINDS = ['due', 'comments', 'agents'] as const;
export type Remind = (typeof REMINDS)[number];

export interface Prefs {
  /** Null as the library has it, empty for ink. */
  accent: string | null;
  /** The ring in the corner of the site's icon, which tells this tab from the site's. */
  badge: boolean;
  /** What is there when Inkstone is opened anew. */
  opens: 'last' | 'spaces' | 'all' | 'waiting' | 'new';

  /** How a day is written in the app: with the name of its month, in figures the way of the language, or as 2026-12-24. */
  dates: 'words' | 'figures' | 'iso';

  /** What is left out of the sidebar: rows by their names, spaces by their ids. */
  hidden: string[];
  /** Rows left out of the insert menu. They are found by their names all the same. */
  out: string[];
  /** Buttons over a text that are under More instead. */
  more: string[];

  /** How much of each post the list of them says. */
  list: 'full' | 'compact' | 'titles';

  // Writing. Null as the library has it.
  font: Font | null;
  /** In px, and in lines to the em. A phone has a size of its own once one was chosen there: `textSize`. */
  size: number;
  leading: number;
  width: 'narrow' | 'regular' | 'wide';
  /** Of the first line of a paragraph, by two characters. */
  indent: boolean;
  /** A little air between Han characters and Latin letters. */
  spaced: boolean;
  /** The line that is written stays at one height. By a sentence or a paragraph, the rest of the text steps back too. */
  focus: 'off' | 'typewriter' | 'sentence' | 'paragraph';
  /** The signs of Markdown come back at the caret, and on a computer nothing comes up over the text by itself: `floats`. */
  markdown: boolean;
  /** How long the text is, over it. */
  count: boolean;
  spell: boolean;
  /** Curly quotes, dashes and ellipses for the straight ones typed. */
  quotes: boolean;
  /** Full-width signs count as the ones Markdown and formulas have: ～～ as ~~, ￥ as $. */
  wide: boolean;
  /** What comes up by itself: the bar over selected words, the + and the handle beside a line. */
  tools: boolean;
  /** What agents changed is marked in the text by itself, until it is kept or taken back. */
  marks: boolean;
  /** The question marks that open the manual. */
  asks: boolean;
  /** What they are reminded of while they are not looking: a draft whose day has come, a comment, an agent that asks for a yes. */
  remind: Remind[];
  /** Only the owner can answer requests to join. */
  remindJoin: boolean;
  /** Keys chosen instead of the usual ones, by what they do. */
  keys: OwnKeys;
  /** Who a new post is by. Null for whoever comes first. */
  author: string | null;

  // What is remembered by itself, and never asked about.
  /** Parts turned from how they begin: a space is open, and a note or a list of posts closed, until somebody says so. */
  folds: string[];
  /** What was put into a text last, by its name in the menu. */
  recent: string[];
  /** The language chosen last for a block of code, which the next one begins with. */
  code: string | null;
  /** What a formula was written in last, which the next one begins with. */
  maths: 'tex' | 'typst';
  /** Whether an agent's changes were looked at paragraph by paragraph last, each as it was over as it is. */
  stacked: boolean;
  /** How pages were set up last, which a new post begins with. */
  sheet: PageSetup | null;

  // What belongs to a screen, as it was last chosen on one of that kind: it is
  // where a new browser begins, or one that has forgotten.
  desk: Screen;
  touch: Screen;
}

/** By the names a browser keeps them under, but for `text`, which `textSize` reads from here. */
export const ON_SCREEN = ['theme', 'scale', 'tongue', 'side', 'width:side', 'width:aside', 'properties', 'beside', 'preview', 'block-code', 'text'] as const;
export type OnScreen = (typeof ON_SCREEN)[number];
export type Screen = Partial<Record<OnScreen, string>>;

export const NEW_PREFS: Prefs = {
  accent: null, badge: true, opens: 'last', dates: 'words', hidden: [], out: [], more: ['find', 'share'],
  list: 'full',
  font: null, size: 16, leading: 1.75, width: 'regular', indent: false, spaced: true,
  focus: 'off', markdown: false, count: true, spell: true, quotes: true, wide: true,
  tools: true, marks: true, asks: true, remind: ['due', 'comments', 'agents'], remindJoin: true, keys: {}, author: null, folds: [], recent: [], code: null, maths: 'tex', stacked: false, sheet: null, desk: {}, touch: {},
};

export const SIZES = { least: 14, most: 22, step: 1 };
export const LEADINGS = { least: 1.4, most: 2.2, step: 0.05 };
/** How wide a line is, in ems. */
export const MEASURES: Record<Prefs['width'], number> = { narrow: 36, regular: 44, wide: 56 };

/** How many of `folds` are kept: what is gone from the library is never taken out of them. */
export const MOST_FOLDS = 400;
/** How many of `recent` there are: few enough to be seen at a glance. */
export const MOST_RECENT = 3;

type Check = { is: string | ((value: unknown) => string); good: (value: unknown) => boolean };
const yes: Check = { is: 'true or false', good: (value) => typeof value === 'boolean' };
const one = (...of: (string | null)[]): Check => ({ is: `one of ${of.map((each) => each ?? 'null').join(', ')}`, good: (value) => of.includes(value as string) });
const within = ({ least, most }: { least: number; most: number }): Check => ({ is: `${least} to ${most}`, good: (value) => typeof value === 'number' && value >= least && value <= most });
const names = (most: number, long = 64): Check => ({ is: `a list of at most ${most} names`, good: (value) => Array.isArray(value) && value.length <= most && value.every((each) => typeof each === 'string' && each.length > 0 && each.length <= long) });
const screen: Check = {
  is: `any of ${ON_SCREEN.join(', ')}, each a word or a number`,
  good: (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.entries(value).every(([name, kept]) => (ON_SCREEN as readonly string[]).includes(name) && typeof kept === 'string' && /^[a-z\d]{1,12}$/u.test(kept)),
};
export const PREFS: Record<keyof Prefs, Check> = {
  accent: { is: '#rrggbb, empty for ink, or null for the library\'s', good: (value) => value === null || value === '' || /^#[\da-f]{6}$/u.test(String(value)) },
  badge: yes,
  opens: one('last', 'spaces', 'all', 'waiting', 'new'),
  dates: one('words', 'figures', 'iso'),
  hidden: names(200), out: names(200, 128), more: names(20),
  list: one('full', 'compact', 'titles'),
  font: one(null, 'sans', 'serif', 'kai', 'mono'),
  size: within(SIZES), leading: within(LEADINGS), width: one('narrow', 'regular', 'wide'), indent: yes, spaced: yes,
  focus: one('off', 'typewriter', 'sentence', 'paragraph'), markdown: yes, count: yes, spell: yes, quotes: yes, wide: yes,
  tools: yes, marks: yes, asks: yes, remindJoin: yes, remind: { is: `any of ${REMINDS.join(', ')}`, good: (value) => Array.isArray(value) && new Set(value).size === value.length && value.every((each) => REMINDS.includes(each as Remind)) }, keys: { is: (value) => ownKeysTrouble(value)!, good: (value) => !ownKeysTrouble(value) }, folds: names(MOST_FOLDS, 128), recent: names(MOST_RECENT, 128), code: { is: 'a language, or null', good: (value) => value === null || (typeof value === 'string' && /^[\w#+.-]{1,40}$/u.test(value)) }, maths: one('tex', 'typst'), stacked: yes, sheet: { is: 'a page setup, or null', good: isSetup }, desk: screen, touch: screen,
  author: { is: 'the id of an author, or null', good: (value) => value === null || (typeof value === 'string' && value.length > 0 && value.length <= 40) },
};

/** How large a text is on one kind of screen, in px: as on a computer, until somebody chooses otherwise on a phone. */
export function textSize({ size, touch }: Prefs, kind: 'touch' | 'desk'): number {
  const own = Number(kind === 'touch' ? touch.text : undefined);
  return PREFS.size.good(own) ? own : size;
}

/** Whether tools come up by themselves. A phone has no keys to do without them. */
export const floats = ({ tools, markdown }: Prefs, kind: 'touch' | 'desk'): boolean => tools && !(markdown && kind === 'desk');

/** What is wrong with a change to them, or nothing. */
export function prefsTrouble(set: Record<string, unknown>): string | null {
  for (const [name, value] of Object.entries(set)) {
    const check = Object.hasOwn(PREFS, name) ? PREFS[name as keyof Prefs] : null;
    if (!check) return `There is no "${name}"`;
    if (!check.good(value)) return `${name} is ${typeof check.is === 'string' ? check.is : check.is(value)}`;
  }
  return null;
}

/** What was several choices once, as the nearest that there is now. */
function mended({ dense, covers, openings, typewriter, ...kept }: Record<string, unknown>): Record<string, unknown> {
  const list = covers === false && openings === false ? 'titles' : dense === true || covers === false || openings === false ? 'compact' : 'full';
  return { list, ...kept, ...(typewriter === true && (kept.focus ?? 'off') === 'off' ? { focus: 'typewriter' } : {}) };
}

/** As they were kept, by this version or another one: what is not known or not good is as it is for everybody. */
export function readPrefs(kept: unknown): Prefs {
  const good = Object.entries(mended(typeof kept === 'object' && kept ? { ...kept } : {})).filter(([name, value]) => Object.hasOwn(PREFS, name) && PREFS[name as keyof Prefs].good(value));
  return { ...NEW_PREFS, ...Object.fromEntries(good) };
}
