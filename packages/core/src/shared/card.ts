// A picture for shared links, for posts that have none of their own. A service
// out on the web draws it from its address, so all that is made here is that
// address: one with marks such as {title} in it is filled in, any other one is
// taken for an OGIS (https://github.com/bunizao/ogis).

import type { SpaceFields } from './model.ts';

/** Who draws it until the owner names another, or none. */
export const CARD_SERVICE = 'https://og.tuuhub.com';

/** The looks OGIS has. It falls back to its first for one it does not know. */
export const CARD_THEMES: [string, string][] = [
  ['pixel', 'Pixel'], ['modern', 'Modern'], ['editorial', 'Editorial'], ['swiss', 'Swiss'], ['terminal', 'Terminal'], ['gallery', 'Gallery'],
  ['postcard', 'Postcard'], ['bauhaus', 'Bauhaus'], ['blueprint', 'Blueprint'], ['oil', 'Oil'], ['minimal', 'Minimal'],
];

/** What can be on it, and how much of each. */
const ROOM = { title: 200, site: 80, excerpt: 300, author: 80, tag: 40, date: 40, lang: 20, avatar: 2000, icon: 2000, accent: 7, ts: 20 };
export type CardFacts = Partial<Record<keyof typeof ROOM, string>>;
type Card = Partial<Pick<SpaceFields, 'card' | 'cardTheme'>>;

const isPattern = (address: string) => /\{\w+\}/u.test(address);
/** Whether the service is one whose looks are known here. */
export const hasThemes = ({ card }: Card): boolean => Boolean(card) && !isPattern(card!);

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

/** A day the way the language of the text says it. `zone`: where it is that day, or else here. */
export const dayIn = (date: string, lang: string, zone?: string): string => new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: zone }).format(new Date(date));
