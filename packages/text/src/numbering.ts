// How headings count themselves: 1, 1.1, or Question 1, Question 2. Which
// number one has is never in the text, so it is right wherever it is moved.

/** Empty for none, one of these, or words of somebody's own with `{n}` in them, or `{一}` for 一, 二, 三. */
export const NUMBERINGS = ['sections', 'questions'] as const;
export type Numbering = string;
const BLANK = /\{(?:n|一)\}/u;
export const isNumbering = (value: unknown): value is Numbering => typeof value === 'string' && (!value || (NUMBERINGS as readonly string[]).includes(value) || (value.length <= 60 && !/\n/u.test(value) && BLANK.test(value)));

const QUESTION: Record<string, string> = { zh: '第{一}题', ja: '問{n}', ko: '문제 {n}', de: 'Aufgabe {n}', fr: 'Exercice {n}', es: 'Ejercicio {n}', en: 'Question {n}' };
const SECTION: Record<string, string> = { zh: '第 {n} 节', ja: '{n} 節', ko: '{n}절', de: 'Abschnitt {n}', fr: 'Section {n}', es: 'Sección {n}', en: 'Section {n}' };
const codeOf = (lang: string) => lang.toLowerCase().split('-')[0]!;
const isFar = (lang: string) => /^(?:zh|ja)$/u.test(codeOf(lang));

const DIGITS = '零一二三四五六七八九';
/** Up to 99, and in figures from there. */
export const inHan = (n: number): string => (n > 99 ? String(n) : n < 10 ? DIGITS[n]! : `${n < 20 ? '' : DIGITS[Math.floor(n / 10)]}十${n % 10 ? DIGITS[n % 10] : ''}`);

/** The words around the number of a question, or null where headings are 1, 1.1. */
export const wordsAround = (numbering: Numbering, lang: string): string | null => (numbering === 'questions' ? QUESTION[codeOf(lang)] ?? QUESTION.en! : numbering === 'sections' ? null : numbering);
const written = (words: string, n: number) => words.replace(/\{n\}/gu, String(n)).replace(/\{一\}/gu, inHan(n));

export interface Numbered {
  /** Before the heading. Empty where it has none. */
  number: string;
  /** Between that and what the heading says. */
  after: string;
  /** Where something refers to it. */
  said: string;
  /** In figures alone, whatever words are around it: `2.1`. */
  at: string;
}
const NONE: Numbered = { number: '', after: '', said: '', at: '' };

/** The number of each heading in a text, from their levels. The highest level there is counts as the first. */
export function numbersOf(levels: number[], numbering: Numbering, lang: string): Numbered[] {
  if (!numbering) return levels.map(() => NONE);
  const top = Math.min(...levels);
  const words = wordsAround(numbering, lang);
  const at: number[] = [];
  return levels.map((level) => {
    const deep = level - top;
    at.length = deep + 1;
    for (let index = 0; index <= deep; index += 1) at[index] ??= 0;
    at[deep]! += 1;
    const figures = at.join('.');
    if (words === null) return { number: figures, after: '\u2002', said: (SECTION[codeOf(lang)] ?? SECTION.en!).replace('{n}', figures), at: figures };
    const first = written(words, at[0]!);
    if (!deep) return { number: first, after: isFar(lang) ? '　' : /[\p{L}\p{N}]$/u.test(first) ? '. ' : ' ', said: first, at: figures };
    if (deep > 1) return NONE;
    const part = isFar(lang) ? `（${at[1]}）` : `(${at[1]! > 26 ? at[1] : String.fromCharCode(96 + at[1]!)})`;
    return { number: part, after: isFar(lang) ? '' : ' ', said: at[0] ? `${first}${part}` : part, at: figures };
  });
}

// --- Written by hand ---------------------------------------------------------------

/** What people call a question themselves. */
const ASKED = /^(?:第\s*(?<han>\d{1,3}|[零〇一二两三四五六七八九十]{1,3})\s*[题題問道](?!目)|(?:question|problem|exercise|aufgabe|exercice|ejercicio|問|문제|q)\s*\.?\s*(?<n>\d{1,3})(?![\p{L}\p{N}]))/iu;
const FIGURES = /^(?<n>\d{1,3}(?:\.\d{1,3})*)(?=[\s.:：、．)）]|$)/u;
const PART = /^[(（](?:\d{1,2}|[a-z])[)）]/iu;
const BREAK = /^\s*[.:：、．)）\-–—]?\s*/u;
const fromHan = (said: string): number => {
  if (/^\d+$/u.test(said)) return Number(said);
  const [tens, ones] = said.includes('十') ? said.split('十') : ['', said];
  const digit = (one = '') => (one === '两' ? 2 : one === '〇' ? 0 : DIGITS.indexOf(one));
  return (said.includes('十') ? 10 * (tens ? digit(tens) : 1) : 0) + (ones ? digit(ones) : 0);
};

/** Whether this is a question with its number and nothing more, and which. */
export function askedIn(words: string): number | null {
  const found = words.match(ASKED);
  return found && found[0].length === words.length ? fromHan(found.groups!.han ?? found.groups!.n!) : null;
}

/**
 * How many letters of a heading are a number somebody wrote before it, which is
 * one too many once it has its own. Figures alone may be what it says, so they
 * are one only where they are the very same.
 */
function byHand(words: string, { number, at }: Numbered): number {
  if (!number) return 0;
  const figures = words.match(FIGURES);
  const next = words.slice(number.length);
  const said = words.match(ASKED)?.[0]
    ?? (figures?.groups!.n === at ? at : undefined)
    // Its own number, and not the beginning of another one or of a word.
    ?? (words.startsWith(number) && !/^(?:目|\.?\p{N})/u.test(next) && !(/[a-z\d]$/iu.test(number) && /^\p{Script=Latin}/u.test(next)) ? number : undefined)
    ?? (/^[(（]/u.test(number) ? words.match(PART)?.[0] : undefined);
  return said ? said.length + words.slice(said.length).match(BREAK)![0].length : 0;
}

/** The same for all headings of a text. `3 reasons` begins with a figure too, so one of those is a number only where others have theirs. */
export function typedIn(words: readonly string[], numbers: readonly Numbered[]): number[] {
  const typed = words.map((one, index) => byHand(one, numbers[index]!));
  const bare = words.map((one, index) => typed[index]! > 0 && /^\d{1,3}(?:\s|$)/u.test(one));
  return typed.filter(Boolean).length > 1 ? typed : typed.map((much, index) => (bare[index] ? 0 : much));
}
