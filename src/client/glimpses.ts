// What a list says of a text without opening it: how it begins, its first
// picture, how long it is. Read from this browser's own copy and kept beside
// it, so the list is whole the moment it opens, without a network too.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type * as Y from 'yjs';

import type { Picture } from '#core/shared/text/cards.ts';
import { openingOf, wordsIn } from '#core/shared/text/markdown.ts';
import { bodyId, langsOf, type Post } from '#core/shared/model.ts';
import { isUnsplash } from '#core/shared/pictures.ts';
import type { Sync } from './sync/sync.ts';

export interface Glimpse {
  /** The revision it was read at. */
  rev: number | null;
  opening: string;
  picture: string;
  /** All of them, for whoever wants one again. */
  pictures?: Picture[];
  words: number;
}

const KEY = 'glimpses';
const SOON_MS = 400;

/** The first picture in a text, inside a block kept as markup too. */
export function pictureIn(node: ProseMirrorNode): string {
  let found = '';
  node.descendants((child) => {
    if (found) return false;
    const { type: { name }, attrs } = child;
    if (name === 'figure') found = String(attrs.src);
    if (name === 'gallery') found = (attrs.pictures as Picture[])[0]?.src ?? '';
    if (name === 'video') found = String(attrs.poster);
    if (child.type.name === 'htmlBlock') found = String(child.attrs.html).match(/<img\b[^>]*?\ssrc="(https?:[^"]+)"/iu)?.[1]?.replaceAll('&amp;', '&') ?? '';
    return !found;
  });
  return found;
}

/** Every picture a text shows as one, in its order. */
export function picturesIn(node: ProseMirrorNode): Picture[] {
  const all: Picture[] = [];
  node.descendants(({ type: { name }, attrs }) => {
    if (name === 'figure') all.push({ src: String(attrs.src), alt: String(attrs.alt ?? ''), w: attrs.w as number | null, h: attrs.h as number | null });
    if (name === 'gallery') all.push(...attrs.pictures as Picture[]);
  });
  return all.filter(({ src }) => src);
}

/** A picture that is in the library, and the last post that shows it. */
export interface Used extends Picture { post: string; title: string }

/** Each once, the last used first. Those of Unsplash are found there, with whose they are. */
export function usedBefore(posts: Post[], seen: Record<string, Glimpse>): Used[] {
  const all = new Map<string, Used>();
  for (const post of [...posts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const cover = post.shareImage ? [{ src: post.shareImage, alt: post.shareImageAlt, w: null, h: null }] : [];
    for (const picture of [...cover, ...langsOf(post).flatMap((lang) => seen[bodyId(post, lang)]?.pictures ?? [])]) {
      const known = all.get(picture.src);
      if (!known && !isUnsplash(picture.src)) all.set(picture.src, { ...picture, post: post.id, title: post.title });
      // A cover does not know its measures, nor a second place always the words.
      else if (known) Object.assign(known, { alt: known.alt || picture.alt, ...(known.w ? {} : { w: picture.w, h: picture.h }) });
    }
  }
  return [...all.values()];
}

export class Glimpses {
  seen: Record<string, Glimpse> = {};
  private listeners = new Set<() => void>();
  private moved = new Set<string>();
  /** Once what was seen last time is here. */
  readonly ready: Promise<void>;
  private timer = 0;
  private reading = false;

  constructor(private sync: Sync, private read: (doc: Y.Doc) => ProseMirrorNode) {
    this.ready = sync.noted<Record<string, Glimpse>>(KEY).then((kept) => { if (kept) this.show({ ...kept, ...this.seen }); });
    sync.onTurn((body) => {
      this.moved.add(body);
      if (this.listeners.size) this.soon(SOON_MS);
    });
  }

  /** Reads on only while somebody looks. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    this.soon(0);
    return () => this.listeners.delete(listener);
  };

  private soon(wait: number): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.catchUp(), wait);
  }

  private show(seen: Record<string, Glimpse>): void {
    this.seen = seen;
    for (const listener of this.listeners) listener();
  }

  private async catchUp(): Promise<void> {
    if (this.reading) return;
    this.reading = true;
    try {
      await this.ready;
      const copies = this.sync.copies();
      const stale = [...copies].filter(([body, rev]) => this.moved.has(body) || rev === null || this.seen[body]?.rev !== rev || !this.seen[body]!.pictures);
      if (!stale.length) return;
      const news: Record<string, Glimpse> = {};
      for (const [body, rev] of stale) {
        this.moved.delete(body);
        news[body] = await this.sync.glance(body, (doc) => {
          const node = this.read(doc);
          return { rev, opening: openingOf(node, 160), picture: pictureIn(node), pictures: picturesIn(node), words: wordsIn(node) };
        });
      }
      this.show(Object.fromEntries(Object.entries({ ...this.seen, ...news }).filter(([body]) => copies.has(body))));
      await this.sync.note(KEY, this.seen);
    } finally {
      this.reading = false;
      if (this.moved.size && this.listeners.size) this.soon(SOON_MS);
    }
  }
}
