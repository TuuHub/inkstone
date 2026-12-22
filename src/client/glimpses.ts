// What a list says of a text without opening it: how it begins, its first
// picture, how long it is. Read from this browser's own copy and kept beside
// it, so the list is whole the moment it opens, without a network too.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type * as Y from 'yjs';

import type { Picture } from '../shared/text/cards.ts';
import { openingOf, wordsIn } from '../shared/text/markdown.ts';
import type { Sync } from './sync/sync.ts';

export interface Glimpse {
  /** The revision it was read at. */
  rev: number | null;
  opening: string;
  picture: string;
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
      const stale = [...copies].filter(([body, rev]) => this.moved.has(body) || rev === null || this.seen[body]?.rev !== rev);
      if (!stale.length) return;
      const news: Record<string, Glimpse> = {};
      for (const [body, rev] of stale) {
        this.moved.delete(body);
        news[body] = await this.sync.glance(body, (doc) => {
          const node = this.read(doc);
          return { rev, opening: openingOf(node, 160), picture: pictureIn(node), words: wordsIn(node) };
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
