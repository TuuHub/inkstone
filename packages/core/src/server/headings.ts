// Headings a link can lead to. Each gets an id made from its words, the way
// GitHub does it, in every script; a list of them is enough for a theme to draw
// the contents of a post.

import { slugify } from '../shared/model.ts';

export interface Heading { id: string; level: number; text: string }

const SIGNS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const wordsOf = (html: string) => html.replace(/<[^>]*>|\[\^[^\]<]+\]/gu, '')
  .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/giu, (whole, number?: string, hex?: string, name?: string) => {
    const code = number ? Number(number) : hex ? parseInt(hex, 16) : 0;
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : SIGNS[name?.toLowerCase() ?? ''] ?? whole;
  }).replace(/\s+/gu, ' ').trim();

/** For one text, handed over in pieces from its beginning. `whole`: all of it, for the ids it has already. */
export class Headings {
  readonly found: Heading[] = [];
  private taken: Set<string>;

  constructor(whole: string) {
    this.taken = new Set([...whole.matchAll(/\sid="([^"]*)"/gu)].map(([, id]) => id!));
  }

  private idFor(text: string): string {
    const words = slugify(text) || 'section';
    for (let n = 0; ; n += 1) {
      const id = n ? `${words}-${n}` : words;
      // `fn1` and `ref1` are for notes.
      if (this.taken.has(id) || /^(?:fn|ref)\d+$/u.test(id)) continue;
      this.taken.add(id);
      return id;
    }
  }

  /** The same piece with an id on every heading. One that somebody gave it stays. */
  name(html: string): string {
    return html.split(/(<!--[\s\S]*?-->|<(pre|script|style|textarea)\b[\s\S]*?<\/\2>)/giu)
      // The name of the tag comes along as a part of its own.
      .map((part, index) => (index % 3 === 2 ? '' : index % 3 ? part : part.replace(/<h([2-4])((?:\s[^>]*)?)>([\s\S]*?)<\/h\1>/giu, (whole, level: string, more: string, inside: string) => {
        const text = wordsOf(inside);
        if (!text) return whole;
        // A link to it goes on leading there when something is put before it.
        const own = more.match(/\sid="([^"]+)"/u)?.[1];
        const id = own ?? this.idFor(wordsOf(inside.replace(/^<span data-number>[^<]*<\/span>/u, '')) || text);
        this.found.push({ id, level: Number(level), text });
        return own ? whole : `<h${level} id="${id}"${more}>${inside}</h${level}>`;
      }))).join('');
  }
}
