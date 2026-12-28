// The vocabulary of a post: what a text may hold, how it is read from HTML and
// written to HTML and Markdown. The browser adds its views on top; the server
// uses these as they are.

import { Mark, Node, mergeAttributes, type Extensions, type JSONContent } from '@tiptap/core';
import CodeBlock from '@tiptap/extension-code-block';
import { HardBreak } from '@tiptap/extension-hard-break';
import { Heading } from '@tiptap/extension-heading';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import StarterKit, { type StarterKitOptions } from '@tiptap/starter-kit';

import { AlternativesMark, HiddenMark } from './aside.ts';
import { alignAttribute, alignContainers, alignOf, inCell } from './align.ts';
import { captionOf, cardNodes, idOf, labelIn, labelled, own, sizeOf, widthOf, type FileOptions, type Width } from './cards.ts';
import { codeInfo, withName } from './info.ts';
import { paperNodes } from './paper.ts';
import { PaywallNode } from './paywall.ts';
import { HighlightMark, UnderlineMark } from './marks.ts';
import { writePicture } from './containers.ts';
import { kindOf, placed } from './maths.ts';
import { appleMusicId, parseMusicDirective, writeMusicDirective, type SongSource } from './songs.ts';

/** A song, kept as an id and written as a `[!music …]` line. */
export const MusicNode = Node.create<{ sources: SongSource[] }>({
  name: 'music',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return { sources: [] };
  },

  addAttributes() {
    return {
      // Read by the rules below. Left to itself, Tiptap would also take a
      // same-named attribute off the element: an embed's own id="embedPlayer".
      id: { default: null, rendered: false, parseHTML: () => null },
      source: { default: null, rendered: false, parseHTML: () => null },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'p',
        priority: 80,
        getAttrs: (element) => {
          const ref = parseMusicDirective(element.textContent ?? '', this.options.sources);
          return ref ? { ...ref } : false;
        },
      },
      {
        tag: 'iframe[src*="music.apple.com"]',
        priority: 80,
        getAttrs: (element) => {
          const id = appleMusicId(element.getAttribute('src') ?? '');
          return id ? { id, source: null } : false;
        },
      },
    ];
  },

  renderHTML: ({ node, HTMLAttributes }) => ['p', mergeAttributes(HTMLAttributes), writeMusicDirective(node.attrs)],
  renderText: ({ node }) => writeMusicDirective(node.attrs),
  renderMarkdown: (node) => writeMusicDirective(node.attrs ?? {}),
});

/** A picture and its caption. */
export const FigureNode = Node.create({
  name: 'figure',
  group: 'block',
  content: 'inline*',
  isolating: true,
  draggable: true,

  addAttributes: () => ({
    src: own(''),
    alt: own(''),
    width: own<Width>('regular'),
    // The picture's own size, so that a page can keep its place while it loads.
    w: own<number | null>(null),
    h: own<number | null>(null),
    /** Where a click on it goes. */
    href: own(''),
    ...labelled,
  }),

  parseHTML() {
    const read = (image: Element | null, box: Element | null) => {
      const src = image?.getAttribute('src');
      return src ? { src, alt: image!.getAttribute('alt') ?? '', width: widthOf(box), ...sizeOf(image!), href: image!.closest('a')?.getAttribute('href') ?? '', label: labelIn(box) } : false;
    };
    return [
      { tag: 'figure', contentElement: captionOf, getAttrs: (element) => read(element.querySelector('img'), element) },
      { tag: 'img[src]', contentElement: (element) => element.ownerDocument!.createElement('figcaption'), getAttrs: (element) => read(element, null) },
    ];
  },

  // The class names are Ghost's, which many themes already style.
  renderHTML({ node }) {
    const { src, alt, width, w, h, href, label } = node.attrs as { src: string; alt: string; width: Width; w: number | null; h: number | null; href: string; label: string };
    const captioned = node.childCount > 0 || Boolean(label);
    const classes = ['kg-card', 'kg-image-card', width === 'regular' ? '' : `kg-width-${width}`, captioned ? 'kg-card-hascaption' : '']
      .filter(Boolean).join(' ');
    const image = ['img', { src, alt, class: 'kg-image', loading: 'lazy', ...(w && h ? { width: w, height: h } : {}) }];
    const shown = href ? ['a', { href }, image] : image;
    const box = { ...idOf(label), class: classes };
    return (captioned ? ['figure', box, shown, ['figcaption', 0]] : ['figure', box, shown]) as never;
  },

  renderMarkdown: (node, helpers) => {
    const caption = helpers.renderChildren(node.content ?? []);
    const { src = '', alt = '', width = 'regular', href = '', label = '' } = node.attrs ?? {};
    // Markdown has no caption, no width, no link and no name; a quoted title carries them.
    const more = [label ? `#${label}` : '', width === 'regular' ? '' : width, href ? `link=${href}` : ''].filter(Boolean).join(' ');
    return writePicture(src, alt, [caption, more && `{${more}}`].filter(Boolean).join(' '));
  },

  markdownTokenName: 'image',
  parseMarkdown: (token, helpers) => {
    const title = token.title ?? '';
    const more = title.match(/\{((?:#[\w:.-]+)?\s*(?:wide|full)?\s*(?:link=\S+)?)\}\s*$/u);
    const caption = more ? title.slice(0, more.index).trim() : title;
    // A title is plain text to Markdown. A credit in it still has its links.
    const said = caption.split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\))/u).filter(Boolean).map((part: string) => {
      const [, text, href] = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/u) ?? [];
      return text ? helpers.createTextNode(text, [{ type: 'link', attrs: { href } }]) : helpers.createTextNode(part);
    });
    const [, label = ''] = more?.[1]?.match(/^#([\w:.-]+)/u) ?? [];
    const [, width = 'regular'] = more?.[1]?.replace(/^#\S+\s*/u, '').match(/^(wide|full)/u) ?? [];
    const [, href = ''] = more?.[1]?.match(/link=(\S+)/u) ?? [];
    return helpers.createNode('figure', { src: token.href, alt: token.text ?? '', width, href, label: label && placed(label, 'figure') }, said);
  },
});

/**
 * Markup there is no block for (a script, a drawing, a form), kept as it was
 * written and written back byte for byte. The one place where a text holds code.
 */
export const HtmlBlockNode = Node.create({
  name: 'htmlBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes: () => ({ html: own('') }),

  // Only what an import or the clipboard marked: see packages/import/src/bring.ts.
  parseHTML: () => [{ tag: '[data-raw-html]', priority: 100, getAttrs: (element) => ({ html: element.getAttribute('data-raw-html') }) }],

  // For the clipboard. The server writes the source itself (see text.ts).
  renderHTML: ({ node }) => ['div', { 'data-raw-html': String(node.attrs.html) }],
  renderText: () => '',
  renderMarkdown: (node) => `\`\`\`html raw\n${String(node.attrs?.html ?? '')}\n\`\`\``,
});

// --- Tables ------------------------------------------------------------------------

/** No widths in the markup: a page lays its columns out by what is in them. */
/** In a table `\|` is only a bar, so the two bars of TeX go by their other name there. */
const barless = (json: JSONContent): JSONContent =>
  (json.type === 'math' ? { ...json, attrs: { ...json.attrs, tex: String(json.attrs?.tex).replace(/\\\|\s*/gu, '\\Vert ') } } : { ...json, ...(json.content ? { content: json.content.map(inCell).map(barless) } : {}) });
export const TableNode = Table.extend({
  // What stands over it is read as an attribute, so it is not a row as well.
  parseHTML: () => [{ tag: 'table' }, { tag: 'caption', ignore: true }],
  addAttributes() {
    return {
      ...this.parent?.(),
      /** What stands over it, in plain words. */
      caption: { default: '', rendered: false, parseHTML: (element: HTMLElement) => [...element.querySelector(':scope > caption')?.childNodes ?? []].filter((child) => !(child as Element).hasAttribute?.('data-number')).map((child) => child.textContent).join('').replace(/\s+/gu, ' ').trim() },
      label: { default: '', rendered: false, parseHTML: (element: HTMLElement) => labelIn(element) },
    };
  },
  renderHTML: ({ node }) => ['table', { ...idOf(node.attrs.label), ...(node.attrs.caption ? { 'data-caption': String(node.attrs.caption) } : {}) }, ['tbody', 0]] as never,
  // As Pandoc has it: a line after the table that begins with a colon.
  renderMarkdown: (json, helpers, context) => {
    const { caption, label } = json.attrs ?? {};
    const more = [caption && String(caption).replace(/\s+/gu, ' '), label && `{#${String(label)}}`].filter(Boolean).join(' ');
    const table = (Table.config.renderMarkdown as (...given: unknown[]) => string)(barless(json), helpers, context);
    return more ? `${table.trimEnd()}\n\n: ${more}` : table;
  },
});
const cell = {
  addAttributes: () => ({
    colspan: { default: 1, parseHTML: (element: HTMLElement) => (element as HTMLTableCellElement).colSpan || 1, renderHTML: ({ colspan }: { colspan?: number }) => (colspan! > 1 ? { colspan } : {}) },
    rowspan: { default: 1, parseHTML: (element: HTMLElement) => (element as HTMLTableCellElement).rowSpan || 1, renderHTML: ({ rowspan }: { rowspan?: number }) => (rowspan! > 1 ? { rowspan } : {}) },
    // The table's own rules ask for it.
    colwidth: own<number[] | null>(null),
    align: {
      default: null,
      parseHTML: alignOf,
      renderHTML: ({ align }: { align?: string | null }) => (align ? { style: `text-align:${align}` } : {}),
    },
  }),
};
export const CellNode = TableCell.extend(cell);
export const HeaderCellNode = TableHeader.extend(cell);
const tableNodes = () => [TableNode.configure({ resizable: false, View: null }), TableRow, HeaderCellNode, CellNode];

// --- Things to do --------------------------------------------------------------------

// GitHub's class names, which many themes already style.
const { markdownTokenizer: tasks } = TaskList.config;
export const TaskListNode = TaskList.extend({
  // It takes the whole rest of a text apart before it looks whether there is a task at all.
  markdownTokenizer: { ...tasks!, tokenize: (source, tokens, lexer) => (/^\s*[-+*]\s+\[[ x]\]\s/iu.test(source) ? tasks!.tokenize(source, tokens, lexer) : undefined) },
  renderHTML: () => ['ul', { class: 'contains-task-list', 'data-type': 'taskList' }, 0],
});
export const TaskItemNode = TaskItem.extend({
  renderHTML: ({ node }) => ['li', { class: 'task-list-item', 'data-type': 'taskItem', 'data-checked': String(Boolean(node.attrs.checked)) },
    ['input', { type: 'checkbox', disabled: '', ...(node.attrs.checked ? { checked: '' } : {}) }], ['div', 0]] as never,
}).configure({ nested: true });

/** `#` and `######` have no level of their own here; the nearest one keeps them headings. */
/** Two in a row would be an empty line, and that is the end of a paragraph. */
const HardBreakNode = HardBreak.extend({
  renderMarkdown: (_json, _helpers, context) => (context.previousNode?.type === 'hardBreak' ? '<br>' : '  \n'),
});

const ParagraphNode = Paragraph.extend({
  addAttributes: () => alignAttribute,
  renderMarkdown: (...given) => {
    const said = (Paragraph.config.renderMarkdown as (...given: unknown[]) => string)(...given);
    // At the end of its line, since a list ends at a line that begins with a tag. One of breaks alone says nothing.
    return /^(?:\s|<br>)+$/u.test(said) ? '' : said.replace(/(\S) {2}\n((?:<br>)+)/gu, '$1$2  \n');
  },
});

const HeadingNode = Heading.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...alignAttribute,
      /** What others refer to it by. */
      label: { default: '', parseHTML: (element: HTMLElement) => { const name = element.getAttribute('data-label') ?? element.id; return kindOf(name) === 'section' ? name : ''; }, renderHTML: ({ label }: { label?: string }) => (label ? { 'data-label': label } : {}) },
    };
  },
  parseMarkdown: (token, helpers) => {
    const tokens = token.tokens ?? [];
    const last = tokens.at(-1);
    const [end, name] = (last?.type === 'text' && last.text?.match(/\s*\{#(sec(?:tion)?:[\p{L}\p{N}_:.-]+)\}$/u)) || [];
    const inside = end === undefined ? tokens : last!.text === end ? tokens.slice(0, -1) : [...tokens.slice(0, -1), { ...last!, raw: last!.text!.slice(0, -end.length), text: last!.text!.slice(0, -end.length) }];
    return helpers.createNode('heading', { level: Math.min(4, Math.max(2, token.depth ?? 2)), ...(name ? { label: placed(name) } : {}) }, helpers.parseInline(inside));
  },
  renderMarkdown: (...given) => {
    const [{ attrs }] = given;
    // One without words still counts.
    const said = (Heading.config.renderMarkdown as (...given: unknown[]) => string)(...given).trim() || '#'.repeat(Number(attrs?.level) || 2);
    return attrs?.label ? `${said} {#${String(attrs.label)}}` : said;
  },
}).configure({
  // The page's h1 is the title field.
  levels: [2, 3, 4],
});

/** What a tab is in code. */
export const CODE = { enableTabIndentation: true, tabSize: 2 };

/** With the name of its file over it, in the box Ghost has for code that says something. */
export const CodeNode = CodeBlock.extend({
  parseHTML() {
    const nameOf = (box: HTMLElement) => box.querySelector('figcaption')?.textContent?.trim() ?? '';
    return [
      {
        tag: 'figure.kg-code-card',
        priority: 90,
        preserveWhitespace: 'full',
        contentElement: 'pre',
        getAttrs: (box) => (box.querySelector('pre') ? { language: withName(box.querySelector('code')?.className.match(/\blanguage-(\S+)/u)?.[1], nameOf(box)) } : false),
      },
      ...this.parent?.() ?? [],
    ];
  },
  renderHTML({ node }) {
    const { language, name } = codeInfo(node.attrs.language);
    const code = ['pre', {}, ['code', language ? { class: `language-${language}` } : {}, 0]];
    return (name ? ['figure', { class: 'kg-card kg-code-card' }, ['figcaption', {}, name], code] : code) as never;
  },
});

export interface WritingOptions {
  /** Without a block of code, for an editor that has one of its own. */
  code?: boolean;
  /** What a screen reader calls a thing to do that has no words yet. */
  todo?: string;
  /** Which words become a link by themselves, where somebody writes. */
  isAddress?: (words: string) => boolean;
  /** For Tiptap's StarterKit, beside what is set here. */
  starter?: Partial<StarterKitOptions>;
}

/** What prose is made of: paragraphs, headings, lists, things to do, tables, code. */
/** Code in a line takes no other look, but it can be hidden with the words around it. */
const Starter = StarterKit.extend({
  addExtensions() {
    return this.parent!().map((one) => (one instanceof Mark && one.name === 'code' ? one.extend({ excludes: 'code bold italic strike link underline highlight' }) : one));
  },
});

export function textNodes({ code = true, todo = 'To-do', isAddress, starter = {} }: WritingOptions = {}): Extensions {
  return [
    Starter.configure({
      heading: false,
      hardBreak: false,
      paragraph: false,
      underline: false,
      // Yjs keeps the history, one per person.
      undoRedo: false,
      // Opening a text must not change it.
      trailingNode: false,
      link: { openOnClick: false, defaultProtocol: 'https', HTMLAttributes: { target: null, rel: null }, ...(isAddress && { shouldAutoLink: isAddress }) },
      codeBlock: false,
      ...starter,
    }),
    Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    ...(code ? [CodeNode.configure(CODE)] : []),
    UnderlineMark,
    HighlightMark,
    HiddenMark,
    AlternativesMark,
    HeadingNode,
    HardBreakNode,
    ParagraphNode,
    ...alignContainers(),
    ...tableNodes(),
    TaskListNode,
    TaskItemNode.configure({ a11y: { checkboxLabel: (node) => node.firstChild?.textContent || todo } }),
  ];
}

export interface PostOptions extends WritingOptions {
  /** Where songs come from, beside Apple Music. */
  songs?: SongSource[];
  /** The address a file is taken from, where that is not its own. */
  files?: Partial<FileOptions>;
  /** Blocks of your own. */
  more?: Extensions;
}

/** All of it, without what only an editor in a browser needs. */
export const postNodes = ({ songs = [], files = {}, more = [], ...writing }: PostOptions = {}): Extensions =>
  [...textNodes(writing), MusicNode.configure({ sources: songs }), FigureNode, ...cardNodes(files), ...more, HtmlBlockNode, PaywallNode, ...paperNodes()];
