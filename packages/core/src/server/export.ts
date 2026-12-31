// Everything here as files anybody can read: a page of Markdown for each text,
// the pictures and sound beside them, and one JSON with what Markdown cannot say.

import { crc32 } from 'node:zlib';

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { forReaders } from '../../../text/src/aside.ts';
import { paywallIn } from '../../../text/src/paywall.ts';
import { writeBlock } from '../shared/blocks/file.ts';
import { fieldsFor, fieldsOf } from '../shared/fields.ts';
import { authorsOf, bodyId, hasSteps, inLang, isByHand, langsOf, MAIN, NEW_POST, NEW_SPACE, type Post } from '../shared/model.ts';
import { hash, secret } from './auth.ts';
import type { Config } from './config.ts';
import { Gone, type Files } from './files.ts';
import type { Sight } from './people.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

const told = (fields: object) => (Object.keys(fields).length ? fields : '');
const line = (name: string, value: unknown): string[] => (value === '' || value === null || value === undefined || value === false || (Array.isArray(value) && !value.length) ? []
  // A JSON string is a YAML string too, and so is a list of them.
  : [`${name}: ${typeof value === 'boolean' ? value : JSON.stringify(value)}`]);

/** A title as a file can be called. */
const plain = (text: string) => text.replace(/[\\/:*?"<>|\s\p{Cc}]+/gu, '-').replace(/^[-.]+|-+$/gu, '').slice(0, 60) || 'untitled';

const HOUR = 60 * 60_000;

export interface Entry { path: string; bytes: Uint8Array | string | { stream(): Promise<ReadableStream<Uint8Array>> }; at?: string }

export class Exports {
  constructor(private store: Store, private texts: Texts, private config: Config, private files: Files) {}

  /** An address where all that this agent may read can be fetched, as it is by then. */
  offer(agent: string): string {
    const key = secret();
    this.store.db.query('DELETE FROM takeouts WHERE expires_at < ?').run(Date.now());
    this.store.db.query('INSERT INTO takeouts (hash, agent, expires_at) VALUES (?, ?, ?)').run(hash(key), agent, Date.now() + HOUR);
    return `${this.config.origin}/takeout/${key}`;
  }
  /** The agent it was given to. */
  whose(key: string): string | null {
    return this.store.db.query<{ agent: string }, [string, number]>('SELECT agent FROM takeouts WHERE hash = ? AND expires_at > ?').get(hash(key), Date.now())?.agent ?? null;
  }

  /** One text with a few lines about itself on top. `whole`: with what is hidden from readers, and every way to say a sentence. */
  markdown(post: Post, lang: string, whole = false): string {
    const { settings } = this.store;
    const tags = this.store.list('tag');
    const main = lang === post.lang;
    const text = this.text(post, lang, whole);
    const isGated = paywallIn(text) >= 0;
    const front = [
      ...line('title', inLang(post, 'title', lang) || post.title),
      ...line('slug', post.slug),
      ...line('id', main ? post.id : ''),
      ...line('translates', main ? '' : post.slug || post.id),
      ...line('lang', lang),
      ...line('date', post.publishedAt),
      ...line('updated', post.updatedAt),
      ...line('status', post.keptAs ? '' : post.archivedAt ? 'archived' : post.live ? 'published' : 'draft'),
      ...line('stage', post.live || post.archivedAt || post.stage === NEW_POST.stage || post.keptAs || !hasSteps(this.store.get('space', post.space) ?? NEW_SPACE) ? '' : post.stage),
      ...line('deferred', post.live || this.store.kindOf(post) !== 'site' ? '' : post.deferred),
      ...line('kept_as', post.keptAs ?? ''),
      ...line('page', post.visibility === 'page'),
      ...line('unlisted', post.visibility === 'unlisted'),
      ...line('access', main && isGated ? post.paywall : ''),
      ...line('featured', post.featured),
      ...line('authors', authorsOf(post, settings).map(({ name }) => name).filter(Boolean)),
      ...line('tags', post.tags.flatMap((id) => tags.filter((tag) => tag.id === id)).map((tag) => tag.name)),
      ...line('excerpt', inLang(post, 'excerpt', lang)),
      ...line('seo_title', inLang(post, 'seoTitle', lang)),
      ...line('seo_description', inLang(post, 'seoDescription', lang)),
      ...line('image', post.shareImage),
      ...line('image_alt', post.shareImageAlt),
      ...line('image_caption', post.shareImageCaption),
      ...line('image_by', post.shareImageBy?.name),
      ...line('image_by_url', post.shareImageBy?.url),
      ...line('canonical', post.canonical),
      ...line('fields', main ? told(fieldsFor(post, fieldsOf(this.store.get('space', post.space)))) : ''),
      ...line('numbering', main ? post.numbering : ''),
      ...line('facts', main ? told(Object.fromEntries(post.facts.map(({ name, value }) => [name, value]))) : ''),
      ...line('sheet', main ? post.sheet : ''),
      ...line('template', main ? post.follows : ''),
      ...line('credits', post.credits.map(({ ai, note }) => (note ? `${ai}: ${note}` : ai))),
    ];
    return `---\n${front.join('\n')}\n---\n\n${this.texts.toMarkdown(text)}\n`;
  }

  private text(post: Post, lang: string, whole: boolean): ProseMirrorNode {
    const text = this.texts.read(this.store.doc(bodyId(post, lang)));
    return whole ? text : forReaders(text).node;
  }

  /** What is put in order lies in folders the way it lies there. */
  private folder(post: Post): string {
    if (post.keptAs) return `${post.keptAs}s`;
    const space = this.store.get('space', post.space);
    const home = this.store.kindOf(post) === 'site' ? ['posts', ...(post.space === MAIN ? [] : [plain(space?.name ?? '')])] : ['notes', plain(space?.name ?? '')];
    if (!isByHand(space ?? NEW_SPACE)) return home.join('/');
    const over: string[] = [];
    const seen = new Set<string>();
    for (let up = this.store.get('post', post.under); up && !seen.has(up.id); up = this.store.get('post', up.under)) { seen.add(up.id); over.unshift(up.slug || plain(up.title)); }
    return [...home, ...over].join('/');
  }

  name(post: Post, lang: string): string {
    const stem = post.slug || plain(post.title);
    return `${stem}${lang === post.lang ? '' : `.${lang}`}.md`;
  }

  /** What a file here is called in a text, by the name it is kept under. */
  private media(text: string): string[] {
    const home = this.config.origin.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    return [...text.matchAll(new RegExp(`(?:${home})?/media/([a-f0-9]{32}\\.\\w+)`, 'gu'))].map((match) => match[1]!);
  }

  /** `sight`: what of the rest goes with them. `whole`: as `markdown` has it. */
  async entries(posts: Post[], withMedia: boolean, sight: Pick<Sight, 'settings' | 'tags'>, whole = true): Promise<Entry[]> {
    const taken = new Map<string, number>();
    // The zip writes UTF-8, the reader normalizes the names and some disks ignore case.
    const keyOf = (path: string) => path.toWellFormed().normalize('NFC').toLowerCase();
    const media = new Set<string>();
    const local = (text: string, up: string) => {
      if (!withMedia) return text;
      for (const name of this.media(text)) {
        media.add(name);
        text = text.replaceAll(`${this.config.origin}/media/${name}`, `${up}media/${this.files.called(name)}`);
      }
      return text;
    };
    const texts = posts.flatMap((post) => langsOf(post).map((lang): Entry => {
      const folder = this.folder(post);
      const name = `${folder}/${this.name(post, lang)}`;
      const key = keyOf(name);
      let path = name;
      let n = taken.get(key);
      if (n !== undefined) {
        const id = post.id.slice(0, 6);
        const withId = (suffix: string) => name.replace(/(\.[\w-]+)?\.md$/u, (end) => `-${suffix}${end}`);
        path = withId(id);
        while (taken.has(keyOf(path))) {
          n += 1;
          path = withId(`${id}-${n}`);
        }
        taken.set(key, n);
      }
      taken.set(keyOf(path), 1);
      return { path, bytes: local(this.markdown(post, lang, whole), '../'.repeat(folder.split('/').length)), at: post.updatedAt };
    }));
    // Before the files are read: the picture of a tag, or the face of an author, is named nowhere else.
    const all = local(JSON.stringify({
      made: new Date().toISOString(),
      settings: sight.settings(),
      tags: sight.tags(),
      blocks: this.store.list('block'),
      entries: posts.map((post) => ({ ...post, live: post.live && { at: post.live.at, url: post.live.url }, texts: Object.fromEntries(langsOf(post).map((lang) => [lang, this.text(post, lang, whole).toJSON() as unknown])) })),
    }, null, 1), '');
    const files = await Promise.all([...media].map(async (name): Promise<Entry[]> => {
      // Not looked at first: a bucket at Cloudflare may be asked a thousand times at a go, and each file is read anyway.
      const file = await this.files.open(name, false);
      return file ? [{ path: `media/${this.files.called(name)}`, bytes: file }] : [];
    }));
    const blocks = this.store.list('block').map((block): Entry => ({ path: `blocks/${block.name}.html`, bytes: writeBlock(block), at: block.updatedAt }));
    return [...texts, ...blocks, { path: 'inkstone.json', bytes: all }, ...files.flat()];
  }
}

const LIMIT = 0xFFFF_FFFF;
/** So much of a file may be held, so that it is read once. A bucket counts each time. */
const HELD = 8 * 1024 * 1024;
const parts = async (file: { stream(): Promise<ReadableStream<Uint8Array>> }) => await file.stream() as unknown as AsyncIterable<Uint8Array>;

/** Files in one, as they are: pictures and film do not get smaller, and text is little. One that turns out to be gone is left out. */
export function zip(entries: Entry[]): ReadableStream<Uint8Array> {
  async function* write(): AsyncGenerator<Uint8Array> {
    const list: Uint8Array[] = [];
    let at = 0;
    let count = 0;
    for (const { path, bytes, at: date } of entries) {
      const file = typeof bytes === 'string' || bytes instanceof Uint8Array ? null : bytes;
      const whole = file ? null : typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes as Uint8Array;
      const first = file && await parts(file).catch((error: unknown) => { if (error instanceof Gone) return null; throw error; });
      if (file && !first) continue;
      count += 1;
      let sum = 0;
      let size = 0;
      // A film is read twice rather than held whole: its sum goes before it.
      const held: Uint8Array[] = [];
      if (whole) { sum = crc32(whole); size = whole.length; } else for await (const chunk of first!) { sum = crc32(chunk, sum); size += chunk.length; if (size <= HELD) held.push(chunk); }
      if (at + size > LIMIT) throw new Error('More than a zip can hold');
      const name = new TextEncoder().encode(path);
      const when = new Date(date ?? Date.now());
      const about = new DataView(new ArrayBuffer(26));
      about.setUint16(0, 20, true);
      // The name is UTF-8.
      about.setUint16(2, 0x0800, true);
      about.setUint16(6, (when.getUTCHours() << 11) | (when.getUTCMinutes() << 5) | (when.getUTCSeconds() >> 1), true);
      about.setUint16(8, ((Math.max(1980, when.getUTCFullYear()) - 1980) << 9) | ((when.getUTCMonth() + 1) << 5) | when.getUTCDate(), true);
      about.setUint32(10, sum, true);
      about.setUint32(14, size, true);
      about.setUint32(18, size, true);
      about.setUint16(22, name.length, true);
      const head = Buffer.concat([Buffer.from([0x50, 0x4B, 3, 4]), Buffer.from(about.buffer), name]);
      const entry = Buffer.alloc(46);
      entry.set([0x50, 0x4B, 1, 2, 20, 0], 0);
      entry.set(new Uint8Array(about.buffer), 6);
      entry.writeUInt32LE(at, 42);
      list.push(entry, name);
      yield head;
      if (whole) yield whole; else if (size <= HELD) yield* held; else for await (const chunk of await parts(file!)) yield chunk;
      at += head.length + size;
    }
    const size = list.reduce((sum, part) => sum + part.length, 0);
    const end = Buffer.alloc(22);
    end.set([0x50, 0x4B, 5, 6], 0);
    end.writeUInt16LE(count, 8);
    end.writeUInt16LE(count, 10);
    end.writeUInt32LE(size, 12);
    end.writeUInt32LE(at, 16);
    yield Buffer.concat([...list, end]);
  }
  const pieces = write();
  return new ReadableStream({
    async pull(controller) {
      const { value, done } = await pieces.next();
      if (done) controller.close(); else controller.enqueue(value);
    },
    async cancel() { await pieces.return(undefined); },
  });
}
