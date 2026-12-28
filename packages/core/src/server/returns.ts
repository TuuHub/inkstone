// What somebody changed in Ghost, on its way back into the text here. Each part
// that went there is remembered with the Markdown it was made of, so that what
// nobody touched stays as it was written, and only the rest is read anew.

import type { JSONContent } from '@tiptap/core';

import { align } from '../../../merge/src/index.ts';
import { bodyId, inLang, langField, type ByLanguage, type Post, type PostFields } from '../shared/model.ts';
import { linkTo } from '../shared/text/posts.ts';
import { together } from '../shared/together.ts';
import type { Published } from './release.ts';
import type { Remarks } from './remarks.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';
import type { UnreadEdits } from './unread.ts';
import { contentOf } from './out.ts';

/** A node of Lexical, which Ghost keeps its texts in. */
export interface Lexical { type: string; children?: Lexical[]; text?: string; format?: number | string; [more: string]: unknown }

export function nodesOf(lexical: string | null | undefined): Lexical[] | null {
  try { return (JSON.parse(lexical ?? '') as { root: Lexical }).root.children ?? null; } catch { return null; }
}

/** Ghost's editor wraps words it opened and saved in more tags than it was given. */
export const plainly = (html: string): string => html.replace(/ (?:style|spellcheck|dir|class|rel|target)="[^"]*"/gu, '').replace(/<\/?(?:span|p)>/gu, '').replace(/<b><strong>/gu, '<strong>').replace(/<\/strong><\/b>/gu, '</strong>').replace(/<i><em>/gu, '<em>').replace(/<\/em><\/i>/gu, '</em>');

const SAYS_NOTHING = new Set(['direction', 'version', 'visibility', 'style', 'detail', 'mode', 'rel', 'target', 'indent', 'value']);
/** A node without what its editor changes by itself, to tell whether a person did. */
export const formOf = (node: Lexical): string => {
  const walk = (value: unknown, key = ''): unknown => {
    if (typeof value === 'string') return key === 'html' ? value : plainly(value);
    if (Array.isArray(value)) {
      const all = value.map((one) => walk(one)) as { text?: string; type?: string; format?: unknown }[];
      return key !== 'children' ? all : all.reduce<typeof all>((some, one) => {
        const last = some.at(-1);
        if (last?.text !== undefined && one.text !== undefined && last.type === one.type && last.format === one.format) last.text += one.text; else some.push(one);
        return some;
      }, []);
    }
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value).filter(([name, one]) => !SAYS_NOTHING.has(name) && one !== null && one !== '').sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, one]) => [name, name === 'type' ? String(one).replace(/^extended-/u, '') : name === 'text' ? one : walk(one, name)]));
  };
  return JSON.stringify(walk(node));
};

// --- As a block of ours ------------------------------------------------------------------------

/** There is no block here that says the same. */
class Unlike extends Error {}
type Mark = NonNullable<JSONContent['marks']>[number];
const FORMATS: [bit: number, mark: string][] = [[1, 'bold'], [2, 'italic'], [4, 'strike'], [8, 'underline'], [16, 'code'], [128, 'highlight']];
const TAGS: Record<string, string> = { strong: 'bold', b: 'bold', em: 'italic', i: 'italic', s: 'strike', del: 'strike', u: 'underline', code: 'code', mark: 'highlight' };
/** `home`: an address as it is written here. */
type Home = (address: string) => string;
const words = (text: string, marks: Mark[]): JSONContent[] => (text ? [{ type: 'text', text, ...(marks.length ? { marks } : {}) }] : []);
const linked = (href: unknown, home: Home): Mark => ({ type: 'link', attrs: { href: home(String(href ?? '')) } });

function inline(nodes: Lexical[], home: Home, marks: Mark[] = []): JSONContent[] {
  return nodes.flatMap((node) => {
    if (node.type === 'linebreak') return [{ type: 'hardBreak' }];
    if (node.type === 'link' || node.type === 'autolink') return inline(node.children ?? [], home, [...marks, linked(node.url, home)]);
    if (node.text === undefined) throw new Unlike();
    const format = Number(node.format) || 0;
    return words(node.text, [...marks, ...FORMATS.filter(([bit]) => format & bit).map(([, type]) => ({ type }))]);
  });
}

const spelled = (text: string) => text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/gu, (entity) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': '\u00a0' })[entity]!);
/** The line of HTML that a card has under it or in it. */
function lineOf(html: string, home: Home): JSONContent[] {
  const open: { tag: string; mark: Mark }[] = [];
  return plainly(html).split(/(<[^>]*>)/u).flatMap((piece) => {
    const [, end, tag = '', rest = ''] = piece.match(/^<(\/?)([a-z][a-z0-9]*)([^>]*)>$/iu) ?? [];
    if (!tag) return words(spelled(piece), open.map(({ mark }) => mark));
    if (tag === 'br') return [{ type: 'hardBreak' }];
    if (end) { open.splice(open.findLastIndex((one) => one.tag === tag), 1); return []; }
    const type = TAGS[tag];
    if (!type && tag !== 'a') throw new Unlike();
    open.push({ tag, mark: type ? { type } : linked(spelled(rest.match(/\shref="([^"]*)"/u)?.[1] ?? ''), home) });
    return [];
  });
}

const paragraph = (content: JSONContent[], align?: unknown): JSONContent => ({ type: 'paragraph', ...(align === 'center' || align === 'right' ? { attrs: { align } } : {}), ...(content.length ? { content } : {}) });

function list({ listType, start, children = [] }: Lexical, home: Home): JSONContent {
  const kind = listType === 'check' ? 'task' : 'list';
  const items: JSONContent[] = [];
  for (const item of children) {
    const inner = (item.children ?? []).filter(({ type }) => type === 'list').map((one) => list(one, home));
    const own = (item.children ?? []).filter(({ type }) => type !== 'list');
    // A list in a point is a point of its own there, after it.
    if (!own.length && inner.length && items.length) { items.at(-1)!.content!.push(...inner); continue; }
    items.push({ type: `${kind}Item`, ...(kind === 'task' ? { attrs: { checked: item.checked === true } } : {}), content: [paragraph(inline(own, home)), ...inner] });
  }
  return { type: kind === 'task' ? 'taskList' : listType === 'number' ? 'orderedList' : 'bulletList', ...(listType === 'number' ? { attrs: { start: Number(start) || 1 } } : {}), content: items };
}

/** The same as a block here, or null when there is none. */
export function blockOf(node: Lexical, home: Home): JSONContent | null {
  const { children = [] } = node;
  const said = (name: string) => String(node[name] ?? '');
  try {
    switch (node.type.replace(/^extended-/u, '')) {
      case 'paragraph': return paragraph(inline(children, home), node.format);
      case 'heading': return { type: 'heading', attrs: { level: Math.min(4, Math.max(2, Number(said('tag').slice(1)) || 2)) }, content: inline(children, home) };
      case 'quote': case 'aside': return { type: 'blockquote', content: [paragraph(inline(children, home))] };
      case 'list': return list(node, home);
      case 'horizontalrule': return { type: 'horizontalRule' };
      case 'codeblock': {
        const title = lineOf(said('caption'), home).map(({ text = '' }) => text).join('').replaceAll('"', '');
        return { type: 'codeBlock', attrs: { language: [said('language'), title && `title="${title}"`].filter(Boolean).join(' ') || null }, content: words(said('code'), []) };
      }
      case 'image': return { type: 'figure', attrs: { src: home(said('src')), alt: said('alt'), href: said('href') && home(said('href')), w: Number(node.width) || null, h: Number(node.height) || null, ...(['wide', 'full'].includes(said('cardWidth')) ? { width: said('cardWidth') } : {}) }, content: lineOf(said('caption'), home) };
      case 'callout': return { type: 'callout', attrs: { emoji: said('calloutEmoji'), color: said('backgroundColor') }, content: lineOf(said('calloutText'), home) };
      case 'paywall': return { type: 'paywall' };
      case 'html': return { type: 'htmlBlock', attrs: { html: said('html') } };
      default: return null;
    }
  } catch (error) {
    if (error instanceof Unlike) return null;
    throw error;
  }
}

// --- What came of a text there ---------------------------------------------------------------------

/** A node as it stood there, and the blocks here that it was made of. */
export interface Sent { form: string; blocks: string[] }

/** The text as it is there, in our blocks. `whole`: whether there is a block here for all of it. What there is none for stays as it was. */
export function gather(sent: Sent[], nodes: Lexical[], asBlock: (node: Lexical) => string | null): { now: Sent[]; whole: boolean } {
  const forms = nodes.map(formOf);
  const kept = align(sent.map(({ form }) => form), forms);
  const now: Sent[] = [];
  let whole = true;
  for (let from = 0, at = 0; from <= sent.length;) {
    let to = from;
    while (to < sent.length && kept[to] === null) to += 1;
    const until = to < sent.length ? kept[to]! : nodes.length;
    const gone = sent.slice(from, to);
    const pairs = gone.length === until - at;
    const made = nodes.slice(at, until).map((node, index) => {
      // HTML that stood for a block here is not that block any more.
      const block = pairs && node.type === 'html' ? null : asBlock(node);
      if (block === null) whole = false;
      return { form: forms[at + index]!, blocks: block === null ? pairs ? gone[index]!.blocks : [] : block ? [block] : [] };
    });
    // Better all of what was there than a hole in it.
    if (!pairs && made.length && made.some((_, index) => asBlock(nodes[at + index]!) === null)) made[0]!.blocks = [...gone.flatMap(({ blocks }) => blocks), ...made[0]!.blocks];
    now.push(...made);
    if (to < sent.length) now.push(sent[to]!);
    at = until + 1;
    from = to + 1;
  }
  return { now, whole };
}

const GHOST = 'Ghost';
/** Fields of a post that are the same thing there, by their name there. */
export const FIELDS = { title: 'title', custom_excerpt: 'excerpt', meta_title: 'seoTitle', meta_description: 'seoDescription' } as const;
export type Said = Record<keyof typeof FIELDS, string>;

/** Brings it into the text as it stands by now, for its owner to look over like anything an agent wrote. */
export class Returns {
  constructor(private store: Store, private texts: Texts, private unread: UnreadEdits, private remarks: Remarks, private origin: string) {}

  /** A post that readers find at an address, as a text here names it. */
  linkOf(address: string): string | null {
    const [at, hash = ''] = address.split(/(?=#)/u) as [string, string?];
    // One in pieces does not have its words in this row, so it is looked at in any case.
    const found = this.store.db.query<{ post: string; content: string }, [string]>(`SELECT post, content FROM published WHERE instr(content, ?) OR instr(content, '{"pieces":') = 1`).all(JSON.stringify(at))
      .find(({ post, content }) => Object.values((JSON.parse(contentOf(this.store.db, post, content)) as Published).texts).some(({ url }) => url === at));
    return found ? linkTo(this.origin, found.post) + hash : null;
  }

  /** One that readers have, and that is not in the trash. */
  post(space: string, id: string): Post | null {
    const post = this.store.get('post', id);
    return post?.live && post.space === space ? post : null;
  }

  asBlock = (node: Lexical, home: Home): string | null => {
    const block = blockOf(node, home);
    try { return block && this.texts.blockMarkdown(this.texts.fromJSON({ type: 'doc', content: [block] }).toJSON().content[0] as JSONContent); } catch { return null; }
  };

  /** Where both changed the same block, what is here stays, and theirs is laid beside it. */
  body(post: Post, lang: string, was: string[], there: string[]): void {
    const body = bodyId(post, lang);
    const { state } = this.store.body(body);
    const doc = this.store.docFrom(state);
    const before = this.texts.read(doc);
    const { text, wish } = together(was, there, this.texts.inBlocks(before));
    const change = this.texts.difference(doc, this.texts.fromMarkdown(text.join('\n\n'), before));
    if (change) {
      this.store.write(body, change, GHOST);
      this.unread.noteBody(post.id, body, state, change, GHOST);
    }
    if (wish.join('\n\n') !== text.join('\n\n')) this.remarks.lay(post, lang, wish.join('\n\n'), GHOST);
  }

  /** False when somebody wrote another one here in the meantime. */
  fields(post: Post, lang: string, was: Said, there: Said, out: Said): boolean {
    const set: Partial<PostFields> = {};
    let whole = true;
    for (const [name, field] of Object.entries(FIELDS) as [keyof Said, ByLanguage][]) {
      if (was[name] === there[name]) continue;
      const here = inLang(post, field, lang);
      if (here === there[name]) continue;
      // What is empty here has a stand-in there, and what came from there before is no one's own.
      if (here && here !== out[name] && here !== was[name]) whole = false; else set[langField(post, field, lang)] = there[name] as never;
    }
    if (Object.keys(set).length) {
      this.store.set('post', post.id, set, GHOST);
      this.unread.noteFields(post, set, GHOST);
    }
    return whole;
  }
}
