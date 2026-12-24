// From a block in a text to what readers see of it. The same code runs in the
// editor and on the server, so what is seen while writing is what goes out.

import type { JSONContent } from '@tiptap/core';

import type { Song } from '../outside.ts';
import type { Given } from '../../../../text/src/directives.ts';
import { checkDirective, type DirectiveRead } from '../text/directives.ts';
import { grammarFor, type AttributeRule, type CodeRule, type DirectiveGrammar, type DirectiveRule } from '../text/grammar.ts';
import { plainText } from '../../../../text/src/markdown.ts';
import type { SongSource } from '../../../../text/src/songs.ts';
import { t } from '../words.ts';
import { builtIn } from './builtin.ts';
import { chatOf, plainChatOf } from './chat.ts';
import type { BlockFields } from './define.ts';
import { frameOf, readLines, readQuote, valuesOf, type Line } from './read.ts';
import { escapeHtml, safeCss, safeHtml } from './safe.ts';
import { CHAT, fill, TemplateError, type Scope } from './template.ts';
import { themed } from '../../../../text/src/theme.ts';

// --- What there is ------------------------------------------------------------------

export interface Blocks {
  /** Every definition, by its name. */
  all: Map<string, BlockFields>;
  /** What the marks in a text may be, the site's own among them. */
  grammar: DirectiveGrammar;
  code: Record<string, CodeRule>;
  /** The ones only the site can draw: it named them, and nobody here defined them. */
  theirs: Set<string>;
}

export const ruleOf = ({ type, required, options, min, max }: BlockFields['fields'][number]): AttributeRule => ({
  ...(required ? { required, minLength: 1 } : {}),
  ...(type === 'number' ? { pattern: min !== undefined && min >= 1 ? '^[1-9]\\d*(?:\\.\\d+)?$' : '^-?\\d+(?:\\.\\d+)?$', ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) } : {}),
  ...(type === 'choice' && options?.length ? { enum: options } : {}),
  ...(type === 'switch' ? { enum: ['on', 'off'] } : {}),
  ...(type === 'link' || type === 'picture' ? { pattern: '^(?:https?:\\/\\/|\\/(?!\\/))\\S+$|^$' } : {}),
});

function ruleFor({ form, fields, label, name, words, about, from }: BlockFields): DirectiveRule {
  return {
    kind: form === 'quote' ? 'inline' : 'block', attributes: Object.fromEntries(fields.map((field) => [field.key, ruleOf(field)])),
    label: label || name, words, about, ...(from.length ? { stands: from } : {}), ...(form === 'quote' ? { reads: true } : {}),
  };
}

/**
 * `made`: the library's own definitions. `site`: what the site it writes for has
 * of its own, as its configuration names it.
 */
export function blocksOf(made: BlockFields[], site: { directives: DirectiveGrammar; code: Record<string, CodeRule> }, sources: SongSource[] = []): Blocks {
  const all = new Map([...builtIn(sources), ...made.filter(({ name }) => name)].map((block) => [block.name, block]));
  const mine = new Set(made.map(({ name }) => name));
  const grammar: DirectiveGrammar = {};
  const code: Record<string, CodeRule> = {};
  for (const block of all.values()) {
    if (block.name === 'music') continue;
    if (block.form === 'lines') code[block.name] = { label: block.label || block.name, words: block.words, about: block.about, start: block.example.split('\n').slice(0, 2).join('\n') };
    else grammar[block.name] = ruleFor(block);
  }
  for (const [name, rule] of Object.entries(site.directives)) if (!mine.has(name)) grammar[name] = rule;
  for (const [name, rule] of Object.entries(site.code)) if (!mine.has(name)) code[name] = { ...code[name], ...rule };
  return { all, grammar: grammarFor(grammar, sources), code, theirs: new Set([...Object.keys(site.directives), ...Object.keys(site.code)].filter((name) => !all.has(name))) };
}

// --- One in a text ------------------------------------------------------------------

/** What a block says, apart from what it looks like: enough to draw it again. */
export interface BlockData {
  name: string;
  /** Only what was filled in. */
  given: Given;
  lines?: Line[];
  title?: string;
  by?: string;
  /** The text inside it, as HTML, and the blocks that stand in it. */
  content?: (string | Inner)[];
  song?: Partial<Song>;
}
export interface Inner { data: BlockData; html: string; plain: string }
export type BlockFound = Omit<BlockData, 'content'> & { inside?: JSONContent[] };

const first = (node: JSONContent) => plainText(node.type === 'blockquote' ? node.content?.[0] ?? {} : node);

/** The block a node is, if it is one that can be drawn here. */
export function blockIn(node: JSONContent, { all, grammar }: Blocks): BlockFound | null {
  if (node.type === 'music') {
    const { id, source } = (node.attrs ?? {}) as { id?: string; source?: string | null };
    return id ? { name: 'music', given: { [source ?? 'id']: String(id) } } : null;
  }
  if (node.type === 'codeBlock') {
    const block = all.get(String(node.attrs?.language ?? '').toLowerCase());
    return block?.form === 'lines' ? { name: block.name, ...readLines(plainText(node), block) } : null;
  }
  if (node.type !== 'paragraph' && node.type !== 'blockquote') return null;
  const text = first(node);
  if (!text.includes('[!')) return null;
  const check = checkDirective(text, grammar);
  const block = check.status === 'ok' ? all.get(check.directive.name) : null;
  if (!block || (block.form === 'quote') !== (node.type === 'blockquote') || block.form === 'lines') return null;
  const { directive } = check as { directive: DirectiveRead };
  if (block.form === 'mark') return { name: block.name, given: directive.attributes };
  const { content, ...said } = readQuote(node, block);
  return { name: block.name, ...said, inside: content };
}

/** What a site that draws galleries, link cards, notes and the like itself calls them, all together. */
export const CARDS = 'cards';

export interface Drawn {
  /** The block in its box, without its styles. */
  html: string;
  css: string;
  /** For where there are no styles. */
  plain: string;
  /** Why it could not be drawn as it is defined. */
  problem?: string;
}

const PLAIN_TAGS = /<(\/?)(section|article|header|footer|aside|figure|figcaption|address)(?=[\s>])[^>]*>/giu;
/** The same words and pictures with nothing around them. */
const bare = (html: string) => html.replace(/<\/(span|b|strong|small|time)>\s*<(?=(?:span|b|strong|small|time|a)[\s>])/giu, '</$1> <').replace(/<svg[\s\S]*?<\/svg>/giu, '').replace(PLAIN_TAGS, '<$1div>')
  .replace(/<([a-z][a-z0-9]*)((?:\s[^>]*)?)>/giu, (_, tag: string, attributes: string) => `<${tag}${[...attributes.matchAll(/\s(href|src|alt|controls|datetime|colspan|rowspan)(?:="[^"]*")?/giu)].map((match) => match[0]).join('')}>`)
  .replace(/<\/?span>/giu, '').replace(/\s*\n\s*/gu, '\n').trim();

/** Styles without the air they were written with. */
const tight = (css: string) => css.replace(/\s*\n\s*/gu, '');

const CONTENT = '\uE000content';

const inside = (data: BlockData, as: 'html' | 'plain') => (data.content ?? []).map((part) => (typeof part === 'string' ? part : part[as])).join('');

/** What was filled in, for whoever wants to do something else with it. */
export const fieldsOf = ({ given, title, by, lines }: BlockData): Record<string, unknown> => ({
  ...Object.fromEntries(Object.entries(given).filter(([, value]) => value !== '')), ...(title ? { title } : {}), ...(by ? { by } : {}), ...(lines ? { lines } : {}),
});

export function draw(data: BlockData, block: BlockFields): Drawn {
  const { name } = block;
  // Both names, so that what a theme says of every link and picture does not go before it.
  const box = `.ink-block.ink-${name}`;
  // What its author can say something of. The box around it is not theirs, and lets nothing out but a shadow.
  const root = `${box}>.ink-in`;
  const values = valuesOf(block.fields, data.given);
  // Not found, or not asked for yet: Apple still knows it by its number.
  const song: Scope = name === 'music' ? { ...data.song, song: data.song?.title || (data.given.id ? 'Apple Music' : '♪'), url: data.song?.url || (data.given.id ? `https://music.apple.com/us/song/${data.given.id}` : '') } : {};
  const scope: Scope = { ...(block.form === 'lines' ? { chat: CHAT } : {}), ...values, ...song, ...(block.form === 'lines' ? { lines: data.lines ?? [] } : {}), ...(block.form === 'quote' ? { title: data.title ?? '', by: data.by ?? '', content: CONTENT } : {}) };
  const label = block.label || name;
  let problem: string | undefined;
  const from = (template: string, as: 'html' | 'plain' = 'html') => {
    try {
      const filled = fill(template, scope);
      const chat = !filled.includes(CHAT) ? '' : as === 'plain' ? plainChatOf(data.lines ?? []) : chatOf(data.lines ?? [], values);
      return safeHtml(filled, `${name}-`, { [CONTENT]: inside(data, as), [CHAT]: safeHtml(chat, `${name}-`) });
    } catch (error) {
      if (!(error instanceof TemplateError)) throw error;
      problem = t('Line {line}: {message}', { line: error.line, message: error.message });
      return '';
    }
  };
  let body: string;
  let plain: string;
  if (block.frame) {
    const address = frameOf(block.frame, values);
    const size = block.height ? `height:${block.height}px` : 'aspect-ratio:16/9';
    body = address ? `<iframe src="${escapeHtml(address)}" title="${escapeHtml(label)}" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation" style="display:block;width:100%;${size};border:0;border-radius:var(--ink-radius,0)"></iframe>` : '';
    plain = block.plain ? bare(from(block.plain, 'plain')) : address ? `<p><a href="${escapeHtml(address)}">${escapeHtml(label)}</a></p>` : '';
  } else {
    body = from(block.template);
    plain = bare(from(block.plain || block.template, 'plain'));
  }
  return {
    html: `<div class="ink-block ink-${name}" data-block="${name}" data-fields="${escapeHtml(JSON.stringify(fieldsOf(data)))}"><div class="ink-in">${body.replace(/\s*\n\s*/gu, '\n').trim()}</div></div>`,
    css: `${themed(`${box}{contain:paint;overflow-clip-margin:1rem;margin:var(--ink-space) 0;font-family:var(--ink-font)}`)}${box},${box} *{box-sizing:border-box}${root}{position:relative}${tight(safeCss(block.css, root, `${name}-`, box))}`,
    plain,
    ...(problem ? { problem } : {}),
  };
}

// --- One in a text, with all that is in it --------------------------------------------

export interface DrawnNode extends Drawn { name: string; data: BlockData }
export interface Drawing {
  markup: (nodes: JSONContent[]) => string;
  song?: (id: string, source: string | null) => Partial<Song> | null;
  /** For a page that has something to lose: makes what the text itself holds safe to show. */
  clean?: (html: string) => string;
  /** Fills in with the styles of every kind that was drawn. */
  css: Map<string, string>;
}

/** Text in which places are held for blocks, from \uE010 to \uE011, by their number. */
export const held = (index: number) => `\uE010${index}\uE011`;
export const betweenHeld = <T>(html: string, held: T[]): (string | T)[] => html.split(/\uE010(\d+)\uE011/u).flatMap((part, index): (string | T)[] => (index % 2 ? held.slice(Number(part), Number(part) + 1) : part ? [part] : []));

/** Everything in its place, with whatever `swap` gives instead of a block. */
export const swapped = (nodes: JSONContent[], swap: (node: JSONContent) => string | null): JSONContent[] => nodes.map((node) => {
  const html = swap(node);
  if (html !== null) return { type: 'htmlBlock', attrs: { html } };
  return node.content ? { ...node, content: swapped(node.content, swap) } : node;
});

export function drawFound({ inside, ...said }: BlockFound, blocks: Blocks, drawing: Drawing): DrawnNode {
  const { markup, song, clean = (html) => html, css } = drawing;
  const block = blocks.all.get(said.name)!;
  const found = said.name === 'music' ? Object.entries(said.given).map(([source, id]) => song?.(id, source === 'id' ? null : source))[0] : null;
  const inner: Inner[] = [];
  const text = inside && clean(markup(swapped(inside, (node) => {
    const it = drawNode(node, blocks, drawing);
    return it && held(inner.push({ data: it.data, html: it.html, plain: it.plain }) - 1);
  })));
  const data: BlockData = { ...said, ...(found ? { song: found } : {}), ...(text === undefined ? {} : { content: betweenHeld(text, inner) }) };
  const drawn = draw(data, block);
  css.set(said.name, drawn.css);
  return { ...drawn, name: said.name, data };
}

/** The same again by what is defined now. `css` fills in as above; null when there is no such block any more, or none that `wanted` asks for. */
export function drawData(data: BlockData, blocks: Blocks, css: Map<string, string>, wanted: (name: string) => boolean = () => true): DrawnNode | null {
  let changed = wanted(data.name);
  const content = data.content?.map((part) => {
    const it = typeof part === 'string' ? null : drawData(part.data, blocks, css, wanted);
    if (!it) return part;
    changed = true;
    return { data: it.data, html: it.html, plain: it.plain };
  });
  const block = changed && blocks.all.get(data.name);
  if (!block) return null;
  const now = { ...data, ...(content ? { content } : {}) };
  const drawn = draw(now, block);
  css.set(data.name, drawn.css);
  return { ...drawn, name: data.name, data: now };
}

export function drawNode(json: JSONContent, blocks: Blocks, drawing: Drawing): DrawnNode | null {
  const found = blockIn(json, blocks);
  return found && drawFound(found, blocks, drawing);
}

/** The example of a definition as a block in a text. `read`: Markdown, for what a quote holds. */
export function exampleOf({ name, form, example }: BlockFields, read: (markdown: string) => JSONContent[]): JSONContent | null {
  const text = example.trim();
  if (!text) return null;
  if (form === 'lines') return { type: 'codeBlock', attrs: { language: name }, content: [{ type: 'text', text }] };
  if (form === 'mark') return { type: 'paragraph', content: [{ type: 'text', text }] };
  return read(text.split('\n').map((line) => `> ${line}`).join('\n')).find((node) => node.type === 'blockquote') ?? null;
}
