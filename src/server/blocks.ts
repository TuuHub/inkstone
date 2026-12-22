// Blocks on the way out. A site that has never heard of Inkstone gets every
// block finished, with its styles; one that draws some of them in its own way
// gets those as they were written; feeds and mail get plain words and pictures.

import type { JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { cardStyles, CARDS } from '../shared/blocks/cards.ts';
import type { BlockFields } from '../shared/blocks/define.ts';
import { betweenHeld, blocksOf, drawData, drawNode, exampleOf, held, swapped, type BlockData, type Blocks } from '../shared/blocks/draw.ts';
import { escapeHtml } from '../shared/blocks/safe.ts';
import { MAIN } from '../shared/model.ts';
import { widgetPage, withRoom } from '../shared/text/widgets.ts';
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

  /** A text as readers get it. */
  finish(node: ProseMirrorNode): { html: string; blocks: Placed[] } {
    const css = new Map<string, string>();
    const found: Piece[] = [];
    // The letters that mark a place below are nobody else's.
    const { content = [] } = JSON.parse(JSON.stringify(node.toJSON()).replace(/[\uE000-\uE01F]/gu, '')) as JSONContent;
    const body = this.texts.markup(swapped(content, (json) => {
      if (json.type === 'widget') return held(found.push(this.widget(json)) - 1);
      const it = drawNode(json, this.now, { markup: this.texts.markup, song: this.songs.known, css });
      if (!it) return null;
      const { name, html, plain, data } = it;
      return held(found.push({ name, html, plain, data, source: this.texts.markup([json]) }) - 1);
    }));
    const cards = cardStyles(body + found.map((piece) => (typeof piece !== 'string' && piece.name === 'widget' ? piece.html : '')).join(''));
    return join([
      ...[...css].map(([name, sheet]) => styles(name, sheet)),
      ...(cards ? [styles(CARDS, cards)] : []),
      ...betweenHeld(body, found),
    ]);
  }

  /** How tall a widget is, once a browser has looked. */
  heights: (name: string) => number[] | null = () => null;

  /** Where nothing runs, there is a way to where it does. */
  private widget(json: JSONContent): Exclude<Piece, string> {
    const html = this.texts.markup([json]);
    const { src = '', title = '' } = json.attrs as { src?: string; title?: string };
    const caption = json.content?.length ? this.texts.markup([{ type: 'paragraph', content: json.content }]) : '';
    return { name: 'widget', html, source: html, plain: `<p><a href="${escapeHtml(widgetPage(src))}">${escapeHtml(title || widgetPage(src))}</a></p>${caption}` };
  }

  /** What a definition makes of its own example. */
  sample(block: BlockFields): { html: string; plain: string } {
    const one = blocksOf([block], { directives: {}, code: {} }, this.config.songSources);
    const node = exampleOf(block, (markdown) => (this.texts.piece(markdown).toJSON() as JSONContent).content ?? []);
    const { html = '', plain = '' } = (node && drawNode(node, one, { markup: this.texts.markup, css: new Map() })) || {};
    return { html, plain };
  }

  /** The same text with its blocks, or those of one name, as they are defined now. One that is gone stays as it was. */
  redone(text: PublishedText, only?: string): PublishedText {
    // Out since before there were blocks, and written on: finished when it goes out next.
    if (!text.blocks) return text;
    const css = new Map<string, string>();
    const pieces = apart(text).map((piece): Piece => {
      const it = typeof piece !== 'string' && piece.data ? drawData(piece.data, this.now, css, only ? (name) => name === only : undefined) : null;
      return it && typeof piece !== 'string' ? { ...piece, html: it.html, plain: it.plain, data: it.data } : piece;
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
      return [lang, { ...rest, html: withRoom(apart(text).map(as).join(''), this.heights) }];
    })) };
  }
}
