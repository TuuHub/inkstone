// What is out, as far as lists, maps and addresses go: read once, without the
// words, and kept up by whatever changes it. The words of a post are read when
// somebody wants them.

import { lead } from './addresses.ts';
import { postsAt } from '../shared/text/posts.ts';
import type { Database, Watched } from './db.ts';
import { packedIn } from './packed.ts';
import type { Published } from './release.ts';

interface Listed { post: string; space: string; slug: string; /** Everything but the words. */ brief: Published; /** The posts that its words lead to. */ leads: string[] }

/** What a list needs of it. */
const brief = (post: Published): Published => ({ ...post, texts: Object.fromEntries(Object.entries(post.texts ?? {}).map(([lang, { title, excerpt, seo, words, url }]) => [lang, { title, excerpt, seo, words, url, html: '', markdown: '' }])) });

/** As it comes out of the database again. */
const plain = <Of>(value: Of): Of => JSON.parse(JSON.stringify(value)) as Of;

/**
 * So many letters of what went out stand in one row: three bytes each at most,
 * and at the edge a row holds 8 MB. A post that is longer has its pieces beside
 * it, and in its own row all but the words, which a version from before reads
 * as a post without any.
 */
export const PIECE = 2_000_000;
const IN_PIECES = '{"pieces":';

/** Whose pieces: of what is out, or of what was taken down. */
type Pieces = 'published_pieces' | 'taken_pieces';

/** What went out of a post, by what stands in its row. */
export function contentOf(db: Database, post: string, content: string, from: Pieces = 'published_pieces'): string {
  if (!content.startsWith(IN_PIECES)) return content;
  return db.query<{ piece: string }, [string]>(`SELECT piece FROM ${from} WHERE post = ? ORDER BY n`).all(post).map(({ piece }) => piece).join('');
}

/** Puts by the pieces of one, if it is too long for its row, and gives what is to stand there. */
export function inPieces(db: Database, post: string, said: string, into: Pieces = 'published_pieces'): string {
  db.query(`DELETE FROM ${into} WHERE post = ?`).run(post);
  if (said.length <= PIECE) return said;
  const add = db.query(`INSERT INTO ${into} (post, n, piece) VALUES (?, ?, ?)`);
  let n = 0;
  for (let at = 0, to = 0; at < said.length; at = to, n += 1) {
    to = Math.min(said.length, at + PIECE);
    // The two halves of a letter stay together.
    if (to < said.length && (said.charCodeAt(to - 1) & 0xfc00) === 0xd800) to -= 1;
    add.run(post, n, said.slice(at, to));
  }
  return JSON.stringify({ pieces: n, ...brief(JSON.parse(said) as Published) });
}

export class Out {
  private rows = new Map<string, Listed>();
  /** By space and address. Of two that went out under one, the first. */
  private slugs = new Map<string, string>();
  /** Every address there was, by post, and which post each leads to. */
  private had = new Map<string, { space: string; slug: string }[]>();
  private leads = new Map<string, string>();
  private turns = { published: -1, addresses: -1 };
  /** How often something happened, and how often of that to one post. */
  private times = 0;
  private timesOf = new Map<string, number>();
  private anew = 0;
  /** Goes up whenever an address may lead elsewhere than it did. */
  private moves = 0;

  constructor(private db: Watched, private origin: string) {}

  /** How the address of a post begins, wherever it stands in a text. */
  private leadsIn(content: string): string[] {
    const at = postsAt(this.origin);
    return [...new Set(content.split(at).slice(1).map((rest) => rest.match(/^[\w-]*/u)![0]))];
  }

  /** All that is out. `first`: what was put by may do, which goes with the first change to any of it. */
  private listed(first: boolean): Listed[] {
    const packed = packedIn(this.db);
    const kept = packed.get<{ origin: string; all: Listed[] }>('out');
    if (first && kept?.it.origin === this.origin) return kept.it.all;
    const all = this.db.query<{ post: string; space: string; slug: string; content: string }, []>('SELECT post, space, slug, content FROM published ORDER BY rowid').all().map(({ content, ...row }) => {
      const said = contentOf(this.db, row.post, content);
      return { ...row, brief: brief(JSON.parse(said) as Published), leads: this.leadsIn(said) };
    });
    if (first) packed.put('out', 0, { origin: this.origin, all });
    return all;
  }
  private read(): void {
    const [published, addresses] = [this.db.turn('published'), this.db.turn('addresses')];
    if (this.turns.published === published && this.turns.addresses === addresses) return;
    this.anew = this.times += 1;
    if (this.turns.published !== published) {
      this.rows = new Map(this.listed(this.turns.published === -1).map((row) => [row.post, row]));
    }
    this.turns = { published, addresses };
    this.isLined = false;
    this.moves += 1;
  }
  /** Whether the addresses are those of what is out. They are only read when somebody comes by one. */
  private isLined = false;
  private line(): void {
    this.read();
    if (this.isLined) return;
    this.isLined = true;
    const packed = packedIn(this.db);
    const kept = packed.get<{ post: string; space: string; slug: string }[]>('addresses');
    const all = kept?.it ?? this.db.query<{ post: string; space: string; slug: string }, []>('SELECT post, space, slug FROM addresses ORDER BY rowid').all();
    if (!kept) packed.put('addresses', 0, all);
    this.had = Map.groupBy(all, ({ post }) => post);
    this.leads = new Map(all.map(({ post, space, slug }) => [`${space} ${slug}`, post]));
    this.slugs = new Map();
    for (const { post, space, slug } of this.rows.values()) if (!this.slugs.has(`${space} ${slug}`)) this.slugs.set(`${space} ${slug}`, post);
    for (const { post, space, slug } of all) if (!this.slugs.has(`${space} ${slug}`) && this.rows.get(post)?.space === space) this.slugs.set(`${space} ${slug}`, post);
  }

  /** Another number each time that one of these is not what it was, or, without any, that something is not. */
  changed(...posts: string[]): number {
    this.read();
    return posts.length ? posts.reduce((sum, post) => sum + (this.timesOf.get(post) ?? 0), this.anew) : this.times;
  }

  /** Another number each time that an address may lead elsewhere. */
  moved(): number { this.read(); return this.moves; }

  /** Those in a space, the first that went out first. */
  in(space: string): Published[] {
    this.read();
    return [...this.rows.values()].filter((row) => row.space === space).map((row) => row.brief);
  }
  /** Which post goes by this name in a space: its id, its address, or one that it had. */
  whose(name: string, space: string): string | null {
    this.line();
    return this.rows.get(name)?.space === space ? name : this.slugs.get(`${space} ${name}`) ?? null;
  }
  /** Without its words. */
  get(post: string): Published | null { this.read(); return this.rows.get(post)?.brief ?? null; }
  /** Those that lead to this one. */
  leadingTo(id: string): Pick<Listed, 'post' | 'space' | 'slug'>[] {
    this.read();
    return [...this.rows.values()].filter(({ post, leads }) => post !== id && leads.includes(id)).map(({ post, space, slug }) => ({ post, space, slug }));
  }
  /** With them. */
  whole(post: string): Published | null {
    const row = this.db.query<{ content: string }, [string]>('SELECT content FROM published WHERE post = ?').get(post);
    return row && JSON.parse(contentOf(this.db, post, row.content)) as Published;
  }
  /** The addresses it had in a space before the one it has. */
  former(space: string, { id, slug }: { id: string; slug: string }): string[] {
    this.line();
    return (this.had.get(id) ?? []).filter((one) => one.space === space && one.slug !== slug).map((one) => one.slug);
  }

  // --- Changes ---

  /** `held` says whether all addresses are held as they are by now. */
  private then(post: string, write: () => void, held: () => boolean): void {
    this.read();
    write();
    this.isLined = held() && this.isLined;
    this.times += 1;
    this.timesOf.set(post, (this.timesOf.get(post) ?? 0) + 1);
    this.turns = { published: this.db.turn('published'), addresses: this.db.turn('addresses') };
  }

  /** An address leads to a post now. Whether all others lead where they did. */
  private joins(post: string, space: string, slug: string, was?: Listed): boolean {
    if (!this.isLined) return false;
    const at = `${space} ${slug}`;
    if (was) return was.space === space && was.slug === slug && this.leads.get(at) === post;
    if (this.leads.has(at) || this.had.has(post)) return false;
    this.leads.set(at, post);
    this.had.set(post, [{ space, slug }]);
    if (!this.slugs.has(at)) this.slugs.set(at, post);
    return true;
  }
  /** From now on readers get this, and its address leads to it. */
  put(space: string, content: Published): void {
    const { id: post, release, slug, updatedAt: at } = content;
    this.read();
    const was = this.rows.get(post);
    if (was?.space !== space || was.slug !== slug) this.moves += 1;
    const said = JSON.stringify(content);
    this.then(post, () => {
      this.db.query('INSERT INTO published (post, space, release, slug, content, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (post) DO UPDATE SET space = excluded.space, release = excluded.release, slug = excluded.slug, content = excluded.content, at = excluded.at')
        .run(post, space, release, slug, inPieces(this.db, post, said), at);
      lead(this.db, space, slug, post);
    }, () => {
      this.rows.set(post, { post, space, slug, brief: plain(brief(content)), leads: this.leadsIn(said) });
      return this.joins(post, space, slug, was);
    });
  }
  /** The same release, looking different. */
  change(post: string, content: Published): void {
    const said = JSON.stringify(content);
    this.then(post, () => { this.db.query('UPDATE published SET content = ? WHERE post = ?').run(inPieces(this.db, post, said), post); }, () => {
      const row = this.rows.get(post);
      if (row) this.rows.set(post, { ...row, brief: plain(brief(content)), leads: this.leadsIn(said) });
      return true;
    });
  }
  drop(post: string): void {
    this.moves += 1;
    this.then(post, () => { this.db.query('DELETE FROM published WHERE post = ?').run(post); this.db.query('DELETE FROM published_pieces WHERE post = ?').run(post); }, () => !this.rows.delete(post));
  }
}
