// Blocks on the way out. A site that has never heard of Inkstone gets every
// block finished, with its styles; one that draws some of them in its own way
// gets those as they were written; feeds and mail get plain words and pictures.

import type { JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { markdownOf } from '../../../markdown/src/index.ts';
import { withFootnotes } from '../../../text/src/footnotes.ts';
import { cardStyles } from '../../../text/src/styles.ts';
import type { BlockFields } from '../shared/blocks/define.ts';
import { betweenHeld, blocksOf, CARDS, drawData, drawNode, exampleOf, held, fieldsOf, swapped, type BlockData, type Blocks } from '../shared/blocks/draw.ts';
import { typedOf } from '../shared/blocks/read.ts';
import { escapeHtml } from '../shared/blocks/safe.ts';
import { MAIN } from '../shared/model.ts';
import { drawsWith } from '../shared/says.ts';
import { untrailed, type Markup } from '../../../text/src/html.ts';
import { readPaper } from '../../../text/src/paper.ts';
import { widgetPage, withRoom } from '../shared/text/widgets.ts';
import type { Part, Whole } from './body.ts';
import type { Config } from './config.ts';
import type { Films } from './films.ts';
import { Headings } from './headings.ts';
import { saysTheSame } from './pages.ts';
import type { Published, PublishedText, Words } from './release.ts';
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
  /** Not a block, but where a part of the text begins, with its Markdown: null when that would not say the same. */
  part?: { markdown: string | null };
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
const isStyles = (piece: Piece): boolean => typeof piece !== 'string' && !piece.data && !piece.part && piece.html.startsWith('<style>');
/** All that no definition drew. */
const besides = (pieces: Piece[]) => pieces.map((piece) => (typeof piece === 'string' ? piece : isStyles(piece) || piece.data ? '' : piece.html)).join('');

function apart({ html, blocks = [] }: Words): Piece[] {
  let last = 0;
  return [...blocks.flatMap(({ at: [from, to], ...rest }): Piece[] => {
    const before = html.slice(last, from);
    last = to;
    return [before, { ...rest, html: html.slice(from, to) }];
  }), html.slice(last)];
}

export class Shelf {
  private kept: Blocks | null = null;

  constructor(private store: Store, private texts: Texts, private config: Config, readonly songs: Songs, readonly films: Films) {
    store.onActions((actions) => { if (actions.some(({ model }) => model === 'block')) this.kept = null; });
  }

  get now(): Blocks {
    return this.kept ??= blocksOf(this.store.list('block'), this.config, this.config.songSources);
  }

  /** What went out, block by block. */
  inBlocks = (markdown: string): string[] => this.texts.inBlocks(this.texts.piece(markdown));

  /** What has to be asked elsewhere before these can be drawn. */
  async ready(nodes: ProseMirrorNode[]): Promise<void> {
    const wanted = new Map<string, [string, string | null]>();
    const films = new Set<string>();
    for (const node of nodes) node.descendants(({ type, attrs }) => { if (type.name === 'embed') films.add(String(attrs.src)); else if (type.name === 'music' && attrs.id) wanted.set(`${attrs.source ?? ''}:${attrs.id}`, [String(attrs.id), attrs.source as string | null]); });
    await Promise.all([...[...wanted.values()].map(([id, source]) => this.songs.find(id, source)), ...[...films].map((src) => this.films.find(src))]);
  }

  /** A text as readers get it. `whole`: what it is only the beginning of, so that its figures and headings count as they do there. */
  finish(node: ProseMirrorNode, lang = '', numbering = '', whole?: ProseMirrorNode): { html: string; blocks: Placed[] } {
    const css = new Map<string, string>();
    const found: Piece[] = [];
    // The letters that mark a place below are nobody else's.
    const { content = [] } = JSON.parse(JSON.stringify(node.toJSON()).replace(/[\uE000-\uE01F]/gu, '')) as JSONContent;
    const own = readPaper(untrailed(content), lang, numbering);
    const paper = whole ? readPaper(untrailed((whole.toJSON() as JSONContent).content ?? []), lang, numbering) : own;
    paper.cited = own.cited;
    const markup = (nodes: JSONContent[]) => this.texts.markup(nodes, paper);
    const body = this.texts.markup(untrailed(content).flatMap((node) => {
      const before = found.length;
      const [drawn] = swapped([node], (json) => {
        if (json.type === 'widget') return held(found.push(this.widget(json, markup)) - 1);
        if (json.type === 'embed') {
          const html = this.film(json, markup);
          return html && held(found.push({ name: 'film', html, source: markup([json]), plain: markup([json]) }) - 1);
        }
        const it = drawNode(json, this.now, { markup, song: this.songs.known, css });
        if (!it) return null;
        const { name, html, plain, data } = it;
        return held(found.push({ name, html, plain, data, source: markup([json]) }) - 1);
      });
      const part = { markdown: found.length > before ? null : this.plainly(node) };
      return [{ type: 'htmlBlock', attrs: { html: held(found.push({ name: '', html: '', source: '', plain: '', part }) - 1) } }, drawn!];
    }), paper, true);
    const cards = cardStyles(body + besides(found));
    return join([
      ...[...css].map(([name, sheet]) => styles(name, sheet)),
      ...(cards ? [styles(CARDS, cards)] : []),
      ...betweenHeld(body, found),
    ]);
  }

  /** With each text also as Markdown for whoever reads it and knows none of the blocks. The same post where its site wants none. `paid`: also of all of it. */
  clean(post: Published, paid = false): Published {
    const { space = MAIN } = this.store.get('post', post.id) ?? {};
    if (this.store.get('space', space)?.markdown === false) return post;
    // The words and pictures that feeds get. What only the site can draw stays as it was written, for the site to say it.
    const { texts } = this.give(post, { draws: this.now.theirs, plain: true, paid });
    const cleaned = <One extends Words>(words: One, { html }: Words): One => ({ ...words, clean: markdownOf(withFootnotes(html)) });
    return { ...post, texts: Object.fromEntries(Object.entries(post.texts).map(([lang, text]) => [lang, cleaned({ ...text, ...(paid && text.paid ? { paid: cleaned(text.paid, texts[lang]!.paid!) } : {}) }, texts[lang]!)])) };
  }

  /** A part of a text as Markdown that any site reads the same way. */
  private plainly(node: JSONContent): string | null {
    if (node.type === 'htmlBlock') return null;
    const markdown = this.texts.blockMarkdown(node);
    // A heading or code is worth more to a theme as what it is, whatever small thing is lost.
    return node.type === 'codeBlock' || (node.type === 'heading' && !node.content?.some(({ type }) => type === 'math' || type === 'cite')) || saysTheSame(markdown, this.texts.markup([node])) ? markdown : null;
  }

  /** A text part by part. What went out before there were parts is one. */
  whole(text: Words): Whole {
    const styles: Record<string, string> = {};
    const parts: Part[] = [];
    const headings = new Headings(text.html);
    for (const piece of apart(text)) {
      if (typeof piece !== 'string' && piece.part) { parts.push({ html: '', markdown: piece.part.markdown, plain: '' }); continue; }
      if (typeof piece !== 'string' && isStyles(piece)) { styles[piece.name] = piece.html.replace(/^<style>|<\/style>$/gu, ''); continue; }
      if (!piece) continue;
      if (!parts.length) parts.push({ html: '', markdown: null, plain: '' });
      const part = parts.at(-1)!;
      if (typeof piece === 'string') { part.html += headings.name(piece); part.plain += piece; continue; }
      // One that is all of its part, and not somewhere in a list or a quote.
      if (!part.html && piece.data) part.module = { name: piece.name, fields: { ...fieldsOf(piece.data), ...typedOf(this.now.all.get(piece.name)?.fields ?? [], piece.data.given) } };
      part.html += piece.html;
      part.plain += piece.plain;
    }
    return { styles, parts: parts.map((part) => ({ ...part, html: withRoom(part.html, this.heights) })) };
  }

  /** How tall a widget is, once a browser has looked. */
  heights: (name: string) => number[] | null = () => null;

  /** A film as a card that asks for no player before it is pressed. Feeds, and sites that draw films themselves, get the player. */
  private film(json: JSONContent, markup: Markup): string | null {
    const { src = '', title = '' } = json.attrs as { src?: string; title?: string };
    const card = this.films.card(src, title ?? '');
    return card && markup([json]).replace(/<iframe\b[^>]*>(?:<\/iframe>)?/u, () => card);
  }

  /** Where nothing runs, there is a way to where it does. */
  private widget(json: JSONContent, markup: Markup): Exclude<Piece, string> {
    const html = markup([json]);
    const { src = '', title = '', label = '' } = json.attrs as { src?: string; title?: string; label?: string };
    const way = `<p><a href="${escapeHtml(widgetPage(src))}">${escapeHtml(title || widgetPage(src))}</a></p>`;
    // One with a number keeps it, for the text names it.
    const under = label && html.match(/<figcaption[\s\S]*<\/figcaption>/u)?.[0];
    if (under) return { name: 'widget', html, source: html, plain: `<figure id="${escapeHtml(label)}">${way}${under}</figure>` };
    const caption = json.content?.length ? markup([{ type: 'paragraph', content: json.content }]) : '';
    return { name: 'widget', html, source: html, plain: way + caption };
  }

  /** What a definition makes of its own example. */
  sample(block: BlockFields): { html: string; plain: string } {
    const one = blocksOf([block], { directives: {}, code: {} }, this.config.songSources);
    const node = exampleOf(block, (markdown) => (this.texts.piece(markdown).toJSON() as JSONContent).content ?? []);
    const { html = '', plain = '' } = (node && drawNode(node, one, { markup: this.texts.markup, css: new Map() })) || {};
    return { html, plain };
  }

  /** The same text with its blocks, or those of one name, as they are defined now. One that is gone stays as it was. */
  redone = (text: PublishedText, only?: string): PublishedText => ({ ...this.redrawn(text, only), ...(text.paid ? { paid: this.redrawn(text.paid, only) } : {}) });
  private redrawn<One extends Words>(text: One, only?: string): One {
    // Out since before there were blocks, and written on: finished when it goes out next.
    if (!text.blocks) return text;
    const css = new Map<string, string>();
    let pieces = apart(text);
    // One that holds the named one gives its whole kind a new sheet, and the others of that kind are drawn for it too.
    for (let known = -1; css.size > known;) {
      known = css.size;
      const names = new Set([...css.keys(), ...(only ? [only] : [])]);
      pieces = apart(text).map((piece): Piece => {
        const it = typeof piece !== 'string' && piece.data ? drawData(piece.data, this.now, css, only ? (name) => names.has(name) : undefined) : null;
        return it && typeof piece !== 'string' ? { ...piece, html: it.html, plain: it.plain, data: it.data } : piece;
      });
    }
    // Those of galleries and the like come with Inkstone, and are brought up to date with everything else.
    if (!only) css.set(CARDS, cardStyles(besides(pieces)));
    const dressed = pieces.map((piece) => (typeof piece !== 'string' && isStyles(piece) && css.has(piece.name) ? styles(piece.name, css.get(piece.name)!) : piece));
    return { ...text, ...join(dressed) };
  }

  /** What the site of a space draws itself. */
  drawnBy(space: string): Set<string> {
    const known = this.store.get('space', space);
    return new Set([...(known ? drawsWith(known) : []), ...(space === MAIN ? [...Object.keys(this.config.directives), ...Object.keys(this.config.code)] : [])]);
  }

  /** `draws`: names of what whoever asked will draw, or `*` for all of it. */
  give(post: Published, { draws, plain = false, parts = false, paid = false }: { draws: ReadonlySet<string>; plain?: boolean; /** Also in its order, piece by piece. */ parts?: boolean; /** Also what is not for everybody. */ paid?: boolean }): Published {
    const as = (piece: Piece) => (typeof piece === 'string' ? piece : draws.has('*') || draws.has(piece.name) ? piece.source : plain ? piece.plain : piece.html);
    const dressed = <One extends Words>(text: One): Omit<One, 'blocks'> => {
      const { blocks: _, ...rest } = text;
      const headings = new Headings(text.html);
      const html = apart(text).map((piece) => (typeof piece === 'string' && !plain ? headings.name(piece) : as(piece))).join('');
      return { ...rest, html: withRoom(html, this.heights), ...(plain ? {} : { headings: headings.found }), ...(parts ? this.whole(text) : {}) };
    };
    return { ...post, texts: Object.fromEntries(Object.entries(post.texts).map(([lang, { paid: all, ...text }]) => [lang, { ...dressed(text), ...(paid && all ? { paid: dressed(all) } : {}) }])) };
  }
}
