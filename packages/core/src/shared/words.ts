// What the interface says, in the language of whoever reads it. The words in
// the code are English; words/zh.ts holds the same in Chinese and words/ja.ts in
// Japanese, and leaving one out there does not compile. To add a language, add a
// file like them and name it in BOOKS and TONGUES.
//
//   t('Delete')                        a word
//   t('{n} post|{n} posts', { n })     one and many
//   t('Open@state')                    same word, other meaning: what follows @ is not shown

import { ja } from './words/ja.ts';
import { zh } from './words/zh.ts';

export type Words = keyof typeof zh;
export type Tongue = 'en' | 'zh' | 'ja';
const BOOKS: Record<Exclude<Tongue, 'en'>, Record<Words, string>> = { zh, ja };
/** Each by its own name. */
export const TONGUES: [Tongue, string][] = [['en', 'English'], ['zh', '中文'], ['ja', '日本語']];

const KEPT = 'tongue';
const inBrowser = typeof document !== 'undefined';

/** What was chosen on this device, or null to go by the browser. */
export const chosenTongue = (): Tongue | null => {
  const kept = inBrowser ? localStorage.getItem(KEPT) : null;
  return TONGUES.some(([id]) => id === kept) ? kept as Tongue : null;
};

/** A page of the manual has an address in each language, for a link that says which. */
export const spoken: Tongue | null = (inBrowser && TONGUES.find(([id]) => window.location?.pathname.startsWith(`/docs/${id}/`))?.[0]) || null;

/** The first of these there are words in, English where there is none. */
export function firstOf(langs: readonly string[]): Tongue {
  const codes = langs.map((lang) => lang.toLowerCase().split('-')[0]);
  return codes.find((code): code is Tongue => TONGUES.some(([id]) => id === code)) ?? 'en';
}
/** Read once: words are taken all over the app as it loads, so a new choice loads it again. */
export const tongue: Tongue = spoken ?? chosenTongue() ?? (inBrowser ? firstOf(navigator.languages) : 'en');

export function chooseTongue(next: Tongue | null): void {
  if (next) localStorage.setItem(KEPT, next);
  else localStorage.removeItem(KEPT);
  window.location.reload();
}

/** For dates and numbers. */
export const locale: string = tongue === 'en' && inBrowser ? navigator.languages.find((lang) => lang.startsWith('en')) ?? 'en' : tongue;

/** Chinese has a blank between its own letters and others. Whether a name begins with one or the other is only known here, and nothing inside it is touched. */
const HAN_THEN = /\p{Script=Han}$/u, THEN_HAN = /^\p{Script=Han}/u, OTHER_THEN = /[\p{Script=Latin}\p{N}]$/u, THEN_OTHER = /^[\p{Script=Latin}\p{N}]/u;
const apart = (left: string, right: string) => ((HAN_THEN.test(left) && THEN_OTHER.test(right)) || (OTHER_THEN.test(left) && THEN_HAN.test(right)) ? ' ' : '');

const fill = (to: Tongue, text: string, values: Record<string, string | number>, numbers: string) => text.replace(/\{(\w+)\}/gu, (whole, key: string, at: number) => {
  const value = values[key];
  if (value === undefined) return whole;
  const said = typeof value === 'number' ? value.toLocaleString(numbers) : value;
  return to === 'zh' && said ? `${apart(text.slice(0, at), said)}${said}${apart(said, text.slice(at + whole.length))}` : said;
});

type Values = Record<string, string | number>;
const say = (to: Tongue, numbers: string, words: Words, values: Values): string => {
  const text = to === 'en' ? words.replace(/@\w+$/u, '') : BOOKS[to][words];
  const [one, many] = text.split('|') as [string, string | undefined];
  return fill(to, many !== undefined && values.n !== 1 ? many : one, values, numbers);
};
export const t = (words: Words, values: Values = {}): string => say(tongue, locale, words, values);
/** The same for somebody who is not looking: the server writes to each in their own. */
export const tellIn = (to: Tongue) => (words: Words, values: Values = {}): string => say(to, to, words, values);

const lists = new Intl.ListFormat(locale, { type: 'conjunction' });
export const listed = (names: string[]): string => (tongue === 'zh' ? names.join('、') : lists.format(names));
/** What one of the packages has to say. Its words stay apart from what they are filled with, so each reader is told in their own language. */
export const said = (note: { say: Words; with?: Record<string, string | string[]> }): string =>
  t(note.say, Object.fromEntries(Object.entries(note.with ?? {}).map(([name, value]) => [name, typeof value === 'string' ? value : listed(value)])));
/** One thing after another, as in a sentence. */
export const sentence = (parts: string[]): string => parts.filter(Boolean).join({ en: ', ', zh: '，', ja: '、' }[tongue]);
/** The name of a post in a sentence. */
export const titled = (title: string) => t('“{title}”', { title });

/** Why a release stopped that knew nothing of what came back from Ghost: the text as it is by now has to go out instead. */
export const BROUGHT = 'It was changed in Ghost, and your text has that by now. Look at it and publish it again';
/** What ends in something of Ghost's own. */
const GHOSTS = [
  ['Ghost is at ', 'Ghost is at {address}', 'address'],
  ['Ghost says: ', 'Ghost says: {what}', 'what'],
  ['Ghost has another post at this address, and put this one at ', 'Ghost has another post at this address, and put this one at {address}', 'address'],
] as const;

/** What the server wrote down in English, in the reader's words where there are any. */
export function relay(text: string): string {
  const status = text.match(/^The site answered (\d+)$/u)?.[1];
  if (status) return t('The site answered {status}', { status });
  const mark = text.match(/^Needs (\{\w+\})$/u)?.[1];
  if (mark) return t('Needs {mark}', { mark });
  // An earlier version wrote the longer ones.
  if (text === 'It did not answer') return t('No response');
  const said = text.match(/^(?:Error|It answered) (.+)$/u)?.[1];
  if (said) return t('Error {what}', { what: said });
  const path = text.match(/^Somebody else wrote (.+): delete it there to have it from here$/u)?.[1];
  if (path) return t('Somebody else wrote {path}: delete it there to have it from here', { path });
  for (const [begins, words, name] of GHOSTS) if (text.startsWith(begins)) return t(words, { [name]: text.slice(begins.length) });
  return Object.hasOwn(zh, text) ? t(text as Words) : text;
}
