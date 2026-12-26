// A picture for shared links, for posts that have none of their own, and over the
// cover of the others where the owner wants that. A service out on the web draws
// it from its address, so all that is made here is that address: one with marks
// such as {title} in it is filled in, any other one is taken for an OGIS
// (https://github.com/bunizao/ogis).

import type { SpaceFields } from './model.ts';
import { atWidth } from './pictures.ts';

/** Who draws it until the owner names another, or none. */
export const CARD_SERVICE = 'https://og.tuuhub.com';

/** The looks OGIS has. It falls back to its first for one it does not know. */
export const CARD_THEMES: [string, string][] = [
  ['pixel', 'Pixel'], ['modern', 'Modern'], ['editorial', 'Editorial'], ['swiss', 'Swiss'], ['terminal', 'Terminal'], ['gallery', 'Gallery'],
  ['postcard', 'Postcard'], ['bauhaus', 'Bauhaus'], ['blueprint', 'Blueprint'], ['oil', 'Oil'], ['minimal', 'Minimal'],
];

/** What can be on it, and how much of each. */
const ROOM = { title: 200, site: 80, excerpt: 300, author: 80, tag: 40, date: 40, lang: 20, avatar: 2000, icon: 2000, accent: 7, ts: 20, image: 2000 };
export type CardFacts = Partial<Record<keyof typeof ROOM, string>>;
type Card = Partial<Pick<SpaceFields, 'card' | 'cardTheme' | 'cardOver'>>;

const isPattern = (address: string) => /\{\w+\}/u.test(address);
/** Whether the service is one whose looks are known here. */
export const hasThemes = ({ card }: Card): boolean => Boolean(card) && !isPattern(card!);

/** Whether the service can be given a cover to draw on. */
export const takesCover = ({ card }: Card): boolean => hasThemes({ card }) || Boolean(card?.includes('{image}'));

/** What can be left off it. An OGIS always puts a title and a name of the site. */
export const CARD_PARTS = ['excerpt', 'author', 'avatar', 'tag', 'date', 'icon'] as const;
/** The letters its look Pixel has. */
export const PIXEL_FONTS: [string, string][] = [['zpix', 'Zpix'], ...['square', 'circle', 'line', 'triangle', 'grid'].map((name): [string, string] => [`geist-${name}`, `Geist Pixel ${name[0]!.toUpperCase()}${name.slice(1)}`])];
export type CardOption = (typeof CARD_PARTS)[number] | 'site' | 'accent' | 'pixelFont';
/** What the address of an OGIS says for every post alike: empty for left off, null where each post has its own. */
export const cardOption = (card: string, name: CardOption): string | null => URL.parse(card)?.searchParams.get(name) ?? null;
/** The address with that in it. */
export function withCardOption(card: string, name: CardOption, value: string | null): string {
  const url = URL.parse(card);
  if (!url) return card;
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  return url.pathname === '/' && !url.search ? url.origin : url.href;
}

/** What is wrong with it, or how it is kept. */
export function readCard(text: string): string | null {
  if (!text) return '';
  const address = /^https?:\/\//iu.test(text) ? text : `https://${text}`;
  const url = URL.parse(address.replaceAll(/[{}]/gu, ''));
  if (!url || /\s/u.test(address) || (isPattern(address) && !address.includes('{title}'))) return null;
  return address;
}

/** Where the picture is, or nothing when no service was named. */
export function cardAddress({ card, cardTheme }: Card, facts: CardFacts): string {
  if (!card) return '';
  // By the letter, so that none is cut in half.
  const short = Object.fromEntries(Object.entries(ROOM).map(([name, most]) => [name, [...(facts[name as keyof CardFacts] ?? '').toWellFormed()].slice(0, most).join('')]));
  if (isPattern(card)) return card.replaceAll(/\{(\w+)\}/gu, (_, name: string) => encodeURIComponent(name === 'theme' ? cardTheme ?? '' : short[name] ?? ''));
  const url = URL.parse(card);
  if (!url) return '';
  if (url.pathname === '/') url.pathname = '/api/og';
  if (cardTheme) url.searchParams.set('theme', cardTheme);
  // What the address already says, such as a colour, stays.
  for (const [name, value] of Object.entries({ ...short, lang: '' })) if (value && !url.searchParams.has(name)) url.searchParams.set(name, value);
  return url.href;
}

/** Whether the cover of a post is drawn on: as the post says, or else its site. */
export const drawsOver = (space: Card, own: boolean | null | undefined): boolean => takesCover(space) && Boolean(own ?? space.cardOver);

/** The picture a shared link shows. Nothing else decides it, so what is looked at while writing is what goes out. */
export const sharedImage = (space: Card, { cover, over }: { cover: string; over: boolean | null | undefined }, facts: Omit<CardFacts, 'image'>): string => (
  cover && !drawsOver(space, over) ? cover : cardAddress(space, { ...facts, image: cover && atWidth(cover, 1200) })
);

/** A day the way the language of the text says it. `zone`: where it is that day, or else here. */
export const dayIn = (date: string, lang: string, zone?: string): string => new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: zone }).format(new Date(date));
