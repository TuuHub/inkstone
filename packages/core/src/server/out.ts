// What is out, as far as lists, maps and addresses go: read once, without the
// words, and kept up by whatever changes it. The words of a post are read when
// somebody wants them.

import { lead } from './addresses.ts';
import type { Watched } from './db.ts';
import type { Published } from './release.ts';

interface Listed { post: string; space: string; slug: string; /** Everything but the words. */ brief: Published }

/** What a list needs of it. */
const brief = (post: Published): Published => ({ ...post, texts: Object.fromEntries(Object.entries(post.texts ?? {}).map(([lang, { title, excerpt, seo, words, url }]) => [lang, { title, excerpt, seo, words, url, html: '', markdown: '' }])) });

/** As it comes out of the database again. */
const plain = <Of>(value: Of): Of => JSON.parse(JSON.stringify(value)) as Of;

export class Out {
  private rows = new Map<string, Listed>();
  /** By space and address. Of two that went out under one, the first. */
  private slugs = new Map<string, string>();
  /** Every address there was, by post. */
  private had = new Map<string, { space: string; slug: string }[]>();
  private turns = { published: -1, addresses: -1 };
  /** How often something happened, and how often of that to one post. */
  private times = 0;
  private timesOf = new Map<string, number>();
  private anew = 0;
  /** Goes up whenever an address may lead elsewhere than it did. */
  private moves = 0;

  constructor(private db: Watched) {}

  private read(): void {
    const [published, addresses] = [this.db.turn('published'), this.db.turn('addresses')];
    if (this.turns.published === published && this.turns.addresses === addresses) return;
    this.anew = this.times += 1;
    if (this.turns.published !== published) {
      const rows = this.db.query<{ post: string; space: string; slug: string; content: string }, []>('SELECT post, space, slug, content FROM published ORDER BY rowid').all();
      this.rows = new Map(rows.map(({ content, ...row }) => [row.post, { ...row, brief: brief(JSON.parse(content) as Published) }]));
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
    const all = this.db.query<{ post: string; space: string; slug: string }, []>('SELECT post, space, slug FROM addresses ORDER BY rowid').all();
    this.had = Map.groupBy(all, ({ post }) => post);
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
  /** With them. */
  whole(post: string): Published | null {
    const row = this.db.query<{ content: string }, [string]>('SELECT content FROM published WHERE post = ?').get(post);
    return row && JSON.parse(row.content) as Published;
  }
  /** The addresses it had in a space before the one it has. */
  former(space: string, { id, slug }: { id: string; slug: string }): string[] {
    this.line();
    return (this.had.get(id) ?? []).filter((one) => one.space === space && one.slug !== slug).map((one) => one.slug);
  }

  // --- Changes ---

  private then(post: string, write: () => void, held: () => void): void {
    this.read();
    write();
    held();
    this.isLined = false;
    this.times += 1;
    this.timesOf.set(post, (this.timesOf.get(post) ?? 0) + 1);
    this.turns = { published: this.db.turn('published'), addresses: this.db.turn('addresses') };
  }

  /** From now on readers get this, and its address leads to it. */
  put(space: string, content: Published): void {
    const { id: post, release, slug, updatedAt: at } = content;
    const was = this.rows.get(post);
    if (was?.space !== space || was.slug !== slug) this.moves += 1;
    this.then(post, () => {
      this.db.query('INSERT INTO published (post, space, release, slug, content, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (post) DO UPDATE SET space = excluded.space, release = excluded.release, slug = excluded.slug, content = excluded.content, at = excluded.at')
        .run(post, space, release, slug, JSON.stringify(content), at);
      lead(this.db, space, slug, post);
    }, () => { this.rows.set(post, { post, space, slug, brief: plain(brief(content)) }); });
  }
  /** The same release, looking different. */
  change(post: string, content: Published): void {
    this.then(post, () => { this.db.query('UPDATE published SET content = ? WHERE post = ?').run(JSON.stringify(content), post); }, () => {
      const row = this.rows.get(post);
      if (row) this.rows.set(post, { ...row, brief: plain(brief(content)) });
    });
  }
  drop(post: string): void {
    this.moves += 1;
    this.then(post, () => { this.db.query('DELETE FROM published WHERE post = ?').run(post); }, () => { this.rows.delete(post); });
  }
}
