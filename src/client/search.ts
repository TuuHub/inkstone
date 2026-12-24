// Finding a post again by what somebody remembers of it: words in any order,
// with or without accents, in the title, the text and the tags.

/** Letters as they are looked for. Each stays in its place, so that a find can be shown in the text itself. */
export const plain = (text: string): string => text.toLowerCase().length === text.length
  ? text.toLowerCase().replace(/[^\p{ASCII}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, (letter) => {
    const bare = letter.normalize('NFKD').replace(/\p{M}/gu, '');
    return bare.length === letter.length ? bare : letter;
  })
  : [...text].map((letter) => (letter.toLowerCase().length === letter.length ? letter.toLowerCase() : letter)).join('');

export interface Searched {
  /** Its titles and address, in every language. */
  names: string;
  /** What else is said of it: tags, summary. */
  about: string;
  /** Its texts, by body. */
  texts: ReadonlyMap<string, string>;
}
export interface Hit {
  /** Whether the names are enough to find it by. */
  named: boolean;
  /** The higher, the closer. */
  rank: number;
  /** The text it was found in, what of the query stands there, and the words around it. */
  text?: { body: string; words: string; around: string };
}

/** Everything of a library as it is looked through. Reading it once is enough for a whole query. */
export const readied = ({ names, about, texts }: Searched): Searched => ({ names: plain(names), about: plain(about), texts: new Map([...texts].map(([body, text]) => [body, plain(text)])) });

const BEFORE = 16;
const AFTER = 48;
/** What stands in a block for the block alone: the end of its settings, and the line between two parts. After a Chinese full stop there is no space. */
const bare = (text: string) => text.replace(/^[^"\[]*"\]/u, '').replace(/(?<=^|\s)-{3,}(?:\s+|$)/gu, '').replace(/(?<=[\u3000-\u303f\uff00-\uffef])\s+/gu, '');
/** The words around a place. A word that was cut in two is left out, but in scripts that have no spaces. */
export function aroundOf(text: string, at: number, length: number): string {
  const [from, to] = [Math.max(0, at - BEFORE), Math.min(text.length, at + length + AFTER)];
  const before = text.slice(from, at);
  const after = text.slice(at + length, to);
  const head = from && /\w/u.test(text[from - 1]!) && /^\w/u.test(before) ? before.replace(/^\w+\W*/u, '') : before;
  const tail = to < text.length && /\w/u.test(text[to]!) && /\w$/u.test(after) ? after.replace(/\W*\w+$/u, '') : after;
  return `${from ? '…' : ''}${bare(head).trimStart()}${text.slice(at, at + length)}${bare(tail).trimEnd()}${to < text.length ? '…' : ''}`;
}

/** Whether a post is what is looked for. `given` has the texts as they are written. */
export function hitOf(query: string, { names, about, texts }: Searched, given: ReadonlyMap<string, string> = texts): Hit | null {
  const whole = plain(query).trim().replace(/\s+/gu, ' ');
  if (!whole) return null;
  const words = [...new Set(whole.split(' '))];
  if (names.startsWith(whole)) return { named: true, rank: 6 };
  if (names.includes(whole)) return { named: true, rank: 5 };
  if (words.every((word) => names.includes(word))) return { named: true, rank: 4 };
  // One letter is in every text, one character is a word.
  if (whole.length < 2 && !/[\p{Script=Han}\p{Script=Hangul}]/u.test(whole)) return null;
  const all = `${names} ${about}`;
  let best: Hit | null = words.every((word) => all.includes(word)) ? { named: false, rank: 3 } : null;
  for (const [body, text] of texts) {
    const at = text.indexOf(whole);
    const rank = at >= 0 ? 2 : words.every((word) => text.includes(word) || all.includes(word)) ? 1 : 0;
    if (!rank || (best && best.rank >= rank && best.text)) continue;
    // The longest word says most about where it is.
    const said = at >= 0 ? whole : words.filter((word) => text.includes(word)).toSorted((a, b) => b.length - a.length)[0];
    if (!said) continue;
    const place = at >= 0 ? at : text.indexOf(said);
    const written = given.get(body) ?? text;
    best = { named: false, rank: Math.max(rank, best?.rank ?? 0), text: { body, words: written.slice(place, place + said.length), around: aroundOf(written, place, said.length) } };
  }
  return best;
}
