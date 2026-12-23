// Links between posts, on the way out. In a text they name the other post, and
// not where it is. Here each is given the address readers find it at by now, in
// the language they are reading. One that is not out has none, and only the
// words of the link are left.

import { bodyId, langsOf, postOfBody, type Post } from '../shared/model.ts';
import { linkedIn, postsAt, readPostLink } from '../shared/text/posts.ts';
import type { Out } from './out.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';
import type { Words } from './words.ts';

const literally = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

export class Links {
  private at: string;
  private anchor: RegExp;
  private written: RegExp;
  private quoted: RegExp;
  private bare: RegExp;

  constructor(private store: Store, private texts: Texts, private origin: string, private out: Out, private words: Words) {
    this.at = postsAt(origin);
    const at = literally(this.at);
    this.anchor = new RegExp(`<a\\b([^>]*?\\shref=")(${at}[^"]*)("[^>]*)>([\\s\\S]*?)</a>`, 'gu');
    this.written = new RegExp(`(?<!!)\\[((?:[^\\[\\]\\\\]|\\\\.|\\[(?:[^\\[\\]\\\\]|\\\\.)*\\])*)\\]\\(<?(${at}[^\\s)>]*)>?((?:\\s+"(?:[^"\\\\]|\\\\.)*")?)\\)`, 'gu');
    this.bare = new RegExp(`${at}[\\w-]{6,64}(?:/[a-z]{2,3}(?![\\w/])(?:-[\\w-]+)?)?(?:#[^\\s"'<>()\\[\\]]+)?`, 'gu');
    this.quoted = new RegExp(`="(${at}[^"]*)"`, 'gu');
  }

  /** `lang`: what it is in, when it is not a whole post and says so itself. `led`: takes the ids of the posts that it leads to. */
  outside<Of>(content: Of, lang = '', led?: Set<string>): Of {
    if (!JSON.stringify(content)?.includes(this.at)) return content;
    const whereTo = (address: string, reading: string): string | null => {
      const link = readPostLink(this.origin, address);
      if (!link) return address;
      led?.add(link.id);
      const post = this.out.get(link.id);
      const url = post && (post.texts[link.lang ?? reading] ?? post.texts[reading] ?? post.texts[post.lang])?.url;
      return url ? url + link.hash : null;
    };
    const say = (text: string, reading: string): string => {
      if (!text.includes(this.at)) return text;
      if (readPostLink(this.origin, text)) return whereTo(text, reading) ?? '';
      return text
        .replace(this.anchor, (_, before: string, was: string, after: string, words: string) => { const to = whereTo(was, reading); return to === null ? words : `<a${before}${to}${after}>${words}</a>`; })
        .replace(this.written, (_, words: string, was: string, title: string) => { const to = whereTo(was, reading); return to === null ? words : `[${words}](${to}${title})`; })
        .replace(this.quoted, (_, was: string) => `="${whereTo(was, reading) ?? ''}"`)
        // Where the address itself is what is to be read.
        .replace(this.bare, (was: string) => whereTo(was, reading) ?? was);
    };
    const walk = (value: unknown, reading: string): unknown => {
      if (typeof value === 'string') return say(value, reading);
      if (Array.isArray(value)) return value.map((one) => walk(one, reading));
      if (typeof value !== 'object' || value === null) return value;
      return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, key === 'texts' && one && typeof one === 'object'
        ? Object.fromEntries(Object.entries(one).map(([code, text]) => [code, walk(text, code)])) : walk(one, reading)]));
    };
    return walk(content, lang) as Of;
  }

  /** Another number each time that one of these may be somewhere else. */
  changed(posts: string[]): number { return this.out.changed(...posts); }

  /** The posts that are out and lead to this one. */
  to(id: string): { post: string; space: string; slug: string }[] {
    return this.store.db.query<{ post: string; space: string; slug: string }, [string, string]>('SELECT post, space, slug FROM published WHERE post <> ? AND instr(content, ?) > 0').all(id, this.at + id);
  }

  /** Everything written here that leads to this one, out or not, the last changed first. */
  from(id: string): Post[] {
    const read = this.words.leadingTo(id);
    // Until all are read: the address lies in a text as it is. That finds words that were deleted too, so those few are read.
    const near = read ?? this.store.db.query<{ body: string }, [string]>(`
      SELECT DISTINCT body FROM (SELECT body, state AS data FROM bodies UNION ALL SELECT body, data FROM body_updates)
      WHERE instr(data, CAST(? AS BLOB)) > 0`).all(this.at + id).map(({ body }) => body);
    const found = new Map<string, Post>();
    for (const body of near) {
      const post = this.store.get('post', postOfBody(body));
      if (!post || post.id === id || found.has(post.id) || !langsOf(post).some((lang) => bodyId(post, lang) === body)) continue;
      if (read || linkedIn(this.texts.read(this.store.doc(body)), this.origin).has(id)) found.set(post.id, post);
    }
    return [...found.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}
