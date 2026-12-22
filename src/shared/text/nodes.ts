// The vocabulary of a post: what a text may hold, how it is read from HTML and
// written to HTML and Markdown. The browser adds its views on top; the server
// uses these as they are.

import { Node, mergeAttributes, type Extensions } from '@tiptap/core';
import { Heading } from '@tiptap/extension-heading';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';

import { appleMusicId, parseMusicDirective, writeMusicDirective, type SongSource } from './music-input.ts';

export type FigureWidth = 'regular' | 'wide' | 'full';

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

  addAttributes() {
    return {
      // Read by the rules below; an <img width="1200"> is not this width.
      src: { default: '', rendered: false, parseHTML: () => null },
      alt: { default: '', rendered: false, parseHTML: () => null },
      width: { default: 'regular', rendered: false, parseHTML: () => null },
      // The picture's own size, so that a page can keep its place while it loads.
      w: { default: null, rendered: false, parseHTML: () => null },
      h: { default: null, rendered: false, parseHTML: () => null },
    };
  },

  parseHTML() {
    const attrs = (image: Element | null, box: Element | null) => {
      const src = image?.getAttribute('src');
      if (!src) return false;
      const width: FigureWidth = box?.classList.contains('kg-width-full') ? 'full'
        : box?.classList.contains('kg-width-wide') ? 'wide' : 'regular';
      const [w, h] = ['width', 'height'].map((name) => Number(image!.getAttribute(name)) || null);
      return { src, alt: image!.getAttribute('alt') ?? '', width, w, h };
    };
    return [
      {
        tag: 'figure',
        contentElement: (element) =>
          (element as HTMLElement).querySelector<HTMLElement>('figcaption') ?? document.createElement('figcaption'),
        getAttrs: (element) => (element.querySelector('iframe') ? false : attrs(element.querySelector('img'), element)),
      },
      { tag: 'img[src]', contentElement: () => document.createElement('figcaption'), getAttrs: (element) => attrs(element, null) },
    ];
  },

  // The class names are Ghost's, which many themes already style.
  renderHTML({ node }) {
    const { src, alt, width, w, h } = node.attrs as { src: string; alt: string; width: FigureWidth; w: number | null; h: number | null };
    const captioned = node.childCount > 0;
    const classes = ['kg-card', 'kg-image-card', width === 'regular' ? '' : `kg-width-${width}`, captioned ? 'kg-card-hascaption' : '']
      .filter(Boolean).join(' ');
    const image = ['img', { src, alt, class: 'kg-image', loading: 'lazy', ...(w && h ? { width: w, height: h } : {}) }] as const;
    return captioned
      ? ['figure', { class: classes }, image, ['figcaption', 0]]
      : ['figure', { class: classes }, image];
  },

  renderMarkdown: (node, helpers) => {
    const caption = helpers.renderChildren(node.content ?? []);
    const { src = '', alt = '', width = 'regular' } = node.attrs ?? {};
    // Markdown has no caption and no width; a quoted title carries both.
    const title = [caption, width === 'regular' ? '' : `{${width}}`].filter(Boolean).join(' ').replaceAll('"', '”');
    return `![${alt}](${src}${title ? ` "${title}"` : ''})`;
  },

  markdownTokenName: 'image',
  parseMarkdown: (token, helpers) => {
    const title = token.title ?? '';
    const width = title.match(/\{(wide|full)\}\s*$/u)?.[1] ?? 'regular';
    const caption = title.replace(/\s*\{(?:wide|full)\}\s*$/u, '');
    // A title is plain text to Markdown. A credit in it still has its links.
    const said = caption.split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\))/u).filter(Boolean).map((part: string) => {
      const [, text, href] = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/u) ?? [];
      return text ? helpers.createTextNode(text, [{ type: 'link', attrs: { href } }]) : helpers.createTextNode(part);
    });
    return helpers.createNode('figure', { src: token.href, alt: token.text ?? '', width }, said);
  },
});

const holdsSong = (element: Element) => Boolean(element.querySelector('iframe[src*="music.apple.com"]'));
/** One picture and at most a caption: what the figure block can hold without loss. */
const isPlainImage = (element: Element) =>
  element.tagName === 'FIGURE' && element.querySelectorAll('img').length === 1
  && [...element.children].every((child) => child.matches('img, picture, figcaption'));

/**
 * Whatever there is no block for yet (galleries, videos, bookmarks, tables),
 * kept as it was written and written back byte for byte. Losing a card in an
 * import would be worse than not being able to edit it.
 */
export const HtmlBlockNode = Node.create({
  name: 'htmlBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return { html: { default: '', rendered: false, parseHTML: () => null } };
  },

  parseHTML() {
    const keep = (element: HTMLElement) =>
      (holdsSong(element) || isPlainImage(element) ? false : { html: element.outerHTML });
    return [
      { tag: 'figure', priority: 70, getAttrs: keep },
      { tag: 'div.kg-card', priority: 70, getAttrs: keep },
      { tag: 'iframe', priority: 60, getAttrs: keep },
      { tag: 'video', priority: 60, getAttrs: keep },
      { tag: 'audio', priority: 60, getAttrs: keep },
      { tag: 'table', priority: 60, getAttrs: keep },
      { tag: 'details', priority: 60, getAttrs: keep },
    ];
  },

  // For the clipboard. The server writes the source itself (see text.ts).
  renderHTML({ node }) {
    const template = document.createElement('template');
    template.innerHTML = String(node.attrs.html);
    const only = template.content.childElementCount === 1 && template.content.childNodes.length === 1
      ? template.content.firstElementChild : null;
    if (only) return only as HTMLElement;
    const box = document.createElement('div');
    box.append(template.content);
    return box;
  },

  renderText: () => '',
  renderMarkdown: (node) => `\`\`\`html raw\n${String(node.attrs?.html ?? '')}\n\`\`\``,
});

/** `#` and `######` have no level of their own here; the nearest one keeps them headings. */
const HeadingNode = Heading.extend({
  parseMarkdown: (token, helpers) =>
    helpers.createNode('heading', { level: Math.min(4, Math.max(2, token.depth ?? 2)) }, helpers.parseInline(token.tokens ?? [])),
}).configure({
  // The page's h1 is the title field.
  levels: [2, 3, 4],
});

export function textNodes(): Extensions {
  return [
    StarterKit.configure({
      heading: false,
      underline: false,
      // Yjs keeps the history, one per person.
      undoRedo: false,
      // Opening a text must not change it.
      trailingNode: false,
      link: { openOnClick: false, defaultProtocol: 'https', HTMLAttributes: { target: null, rel: null } },
      codeBlock: { enableTabIndentation: true, tabSize: 2 },
      dropcursor: { color: false, class: 'ed-dropcursor', width: 2 },
    }),
    Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    HeadingNode,
  ];
}

/** The same vocabulary without a browser. */
export const bareNodes = (sources: SongSource[]): Extensions =>
  [...textNodes(), MusicNode.configure({ sources }), FigureNode, HtmlBlockNode];
