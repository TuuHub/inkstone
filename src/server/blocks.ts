// Blocks on the way out. A site that has never heard of Inkstone gets every
// block finished, with its styles; one that draws some of them in its own way
// gets those as they were written; feeds and mail get plain words and pictures.

import type { JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { cardStyles, CARDS } from '../shared/blocks/cards.ts';
import type { BlockFields } from '../shared/blocks/define.ts';
import { blockIn, blocksOf, draw, exampleOf, type BlockData, type Blocks } from '../shared/blocks/draw.ts';
import { MAIN } from '../shared/model.ts';
import type { Config } from './config.ts';
import type { Published, PublishedText } from './release.ts';
import type { Songs } from './songs.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

/** One block, or the styles of a kind, in the HTML of a text. */
export interface Placed {
  name: string;
  at: [number, number];
  /** As it was written. */
  source: string;
  plain: string;
  /** Enough to draw it again. Styles have none. */
  data?: BlockData;
}

type Piece = string | (Omit<Placed, 'at'> & { html: string });

/** Pieces in a row as one text, and where each of them stands in it. */
function join(pieces: Piece[]): { html: string; blocks: Placed[] } {
  let html = '';
  const blocks: Placed[] = [];
  for (const piece of pieces) {
    if (typeof piece === 'string') { html += piece; continue; }
    const { html: own, ...rest } = piece;
    blocks.push({ ...rest, at: [html.length, html.length + own.length] });
    html += own;
  }
  return { html, blocks };
}
const styles = (name: string, css: string): Piece => ({ name, html: `<style>${css}</style>`, source: '', plain: '' });

function apart({ html, blocks = [] }: PublishedText): Piece[] {
  let last = 0;
  return [...blocks.flatMap(({ at: [from, to], ...rest }): Piece[] => {
    const before = html.slice(last, from);
    last = to;
    return [before, { ...rest, html: html.slice(from, to) }];
  }), html.slice(last)];
}

/** Everything in its place, with whatever `swap` gives instead of a block. */
const swapped = (nodes: JSONContent[], swap: (node: JSONContent) => string | null): JSONContent[] => nodes.map((node) => {
  const html = swap(node);
  if (html !== null) return { type: 'htmlBlock', attrs: { html } };
  return node.content ? { ...node, content: swapped(node.content, swap) } : node;
});

export class Shelf {
  private kept: Blocks | null = null;

  constructor(private store: Store, private texts: Texts, private config: Config, readonly songs: Songs) {
    store.onActions((actions) => { if (actions.some(({ model }) => model === 'block')) this.kept = null; });
  }

  get now(): Blocks {
    return this.kept ??= blocksOf(this.store.list('block'), this.config, this.config.songSources);
  }

  /** What has to be asked elsewhere before these can be drawn. */
  async ready(nodes: ProseMirrorNode[]): Promise<void> {
    const wanted = new Map<string, [string, string | null]>();
    for (const node of nodes) node.descendants(({ type, attrs }) => { if (type.name === 'music' && attrs.id) wanted.set(`${attrs.source ?? ''}:${attrs.id}`, [String(attrs.id), attrs.source as string | null]); });
    await Promise.all([...wanted.values()].map(([id, source]) => this.songs.find(id, source)));
  }

  /** A block and all that is in it. */
  private drawn(json: JSONContent, css: Map<string, string>): { name: string; html: string; plain: string; data: BlockData } | null {
    const found = blockIn(json, this.now);
    if (!found) return null;
    const { inside, ...said } = found;
    const block = this.now.all.get(said.name)!;
    const song = said.name === 'music' ? Object.entries(said.given).map(([source, id]) => this.songs.known(id, source === 'id' ? null : source))[0] : null;
    const within = (as: 'html' | 'plain') => (inside ? { content: this.texts.markup(swapped(inside, (node) => this.drawn(node, css)?.[as] ?? null)) } : {});
    const data: BlockData = { ...said, ...(song ? { song } : {}), ...within('html') };
    const { html, plain, css: own } = draw(data, block);
    css.set(said.name, own);
    const flat = within('plain');
    return { name: said.name, html, plain: flat.content === data.content ? plain : draw({ ...data, ...flat }, block).plain, data };
  }

  /** A text as readers get it. */
  finish(node: ProseMirrorNode): { html: string; blocks: Placed[] } {
    const css = new Map<string, string>();
    const found: Piece[] = [];
    // The letters that mark a place below are nobody else's.
    const { content = [] } = JSON.parse(JSON.stringify(node.toJSON()).replace(/[\uE000-\uE01F]/gu, '')) as JSONContent;
    const body = this.texts.markup(swapped(content, (json) => {
      const it = this.drawn(json, css);
      if (!it) return null;
      found.push({ ...it, source: this.texts.markup([json]) });
      return `\uE010${found.length - 1}\uE011`;
    }));
    const cards = cardStyles(body);
    return join([
      ...[...css].map(([name, sheet]) => styles(name, sheet)),
      ...(cards ? [styles(CARDS, cards)] : []),
      ...body.split(/\uE010(\d+)\uE011/u).map((part, index) => (index % 2 ? found[Number(part)]! : part)),
    ]);
  }

  /** What a definition makes of its own example. */
  sample(block: BlockFields): { html: string; plain: string } {
    const one = blocksOf([block], { directives: {}, code: {} }, this.config.songSources);
    const node = exampleOf(block, (markdown) => (this.texts.piece(markdown).toJSON() as JSONContent).content ?? []);
    const found = node && blockIn(node, one);
    if (!found) return { html: '', plain: '' };
    const { inside, ...said } = found;
    const { html, plain } = draw({ ...said, ...(inside ? { content: this.texts.markup(inside) } : {}) }, block);
    return { html, plain };
  }

  /** The same text with its blocks as they are defined now. One that is gone stays as it was. */
  redone(text: PublishedText): PublishedText {
    const css = new Map<string, string>();
    const pieces = apart(text).map((piece): Piece => {
      const block = typeof piece !== 'string' && piece.data ? this.now.all.get(piece.name) : null;
      if (typeof piece === 'string' || !block) return piece;
      const { html, css: own, plain } = draw(piece.data!, block);
      css.set(piece.name, own);
      return { ...piece, html, plain };
    }).map((piece) => (typeof piece !== 'string' && !piece.data && css.has(piece.name) ? styles(piece.name, css.get(piece.name)!) : piece));
    return { ...text, ...join(pieces) };
  }

  /** What the site of a space draws itself. */
  drawnBy(space: string): Set<string> {
    const names = this.store.get('space', space)?.draws ?? [];
    return new Set([...names, ...(space === MAIN ? [...Object.keys(this.config.directives), ...Object.keys(this.config.code)] : [])]);
  }

  /** `draws`: names of what whoever asked will draw, or `*` for all of it. */
  give(post: Published, { draws, plain = false }: { draws: ReadonlySet<string>; plain?: boolean }): Published {
    const as = (piece: Piece) => (typeof piece === 'string' ? piece : draws.has('*') || draws.has(piece.name) ? piece.source : plain ? piece.plain : piece.html);
    return { ...post, texts: Object.fromEntries(Object.entries(post.texts).map(([lang, text]) => {
      const { blocks: _, ...rest } = text;
      return [lang, { ...rest, html: apart(text).map(as).join('') }];
    })) };
  }
}
