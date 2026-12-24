// Blocks that are more than text: galleries, films, sound, links with a face,
// frames, callouts, toggles, buttons. What a line under or in one says is its
// content, so it is written in place like any other text. The class names are
// Ghost's, which many themes already style; the browser reads its own HTML,
// Ghost's and WordPress's by the same rules.

import { Node, type JSONContent, type MarkdownParseHelpers, type MarkdownRendererHelpers, type MarkdownToken } from '@tiptap/core';

import { isFilm, isFrameable } from '../../import/src/embeds.ts';
import { nameAt } from '../../import/src/names.ts';
import { containerTokenizer, readPictures, writeContainer, writePicture, type Attributes } from './containers.ts';
import { aboutFile, sizeFrom } from './files.ts';
import { appleMusicId } from './songs.ts';

export type Width = 'regular' | 'wide' | 'full';
/** `said`: what stands under it in a gallery, in plain words. By itself a picture has a caption of its own. */
export interface Picture { src: string; alt: string; w: number | null; h: number | null; said?: string }

/** An attribute that only the rules below read. Left to itself, Tiptap would
 *  also take a same-named one off the element. */
export const own = <T>(value: T) => ({ default: value, rendered: false, parseHTML: () => null });

export const widthOf = (box: Element | null, regular: Width = 'regular'): Width => {
  const has = (...names: string[]) => names.some((name) => box?.classList.contains(name));
  return has('kg-width-full', 'alignfull') ? 'full' : has('kg-width-wide', 'alignwide') ? 'wide' : has('kg-width-regular') ? 'regular' : regular;
};
export const classes = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');
export const widthClass = (width: unknown) => (width === 'wide' || width === 'full') && `kg-width-${width}`;
export const sizeOf = (element: Element) => {
  const [w, h] = ['width', 'height'].map((name) => { const said = element.getAttribute(name) ?? ''; return said.endsWith('%') ? null : Number.parseInt(said, 10) || null; });
  return { w: w ?? null, h: h ?? null };
};
export const captionOf = (element: globalThis.Node): HTMLElement => (element as HTMLElement).querySelector<HTMLElement>('figcaption') ?? element.ownerDocument!.createElement('figcaption');
/** The name others in the text refer to it by. With one it has a number, which stands in its caption. */
export const labelled = { label: own('') };
export const labelIn = (box: Element | null) => (/^(?:fig|tbl|eq):/u.test(box?.id ?? '') ? box!.id : '');
export const idOf = (label: unknown) => (label ? { id: String(label) } : {});
const nothing = (element: globalThis.Node): HTMLElement => element.ownerDocument!.createElement('div');
const text = (element: Element, selector: string) => element.querySelector(selector)?.textContent?.replace(/\s+/gu, ' ').trim() ?? '';
const flag = (value: unknown) => value === true || value === 'true';
const string = (value: unknown) => (typeof value === 'string' ? value : '');
const count = (value: unknown) => Number.parseInt(string(value), 10) || null;

/** The three things that write a block as `:::name` and read it again. */
export function container(name: string, node: string, { words, attributes, read, holds = 'line', split }: {
  words?: (attrs: Record<string, unknown>) => string;
  attributes: (attrs: Record<string, unknown>) => Attributes;
  read: (words: string, attributes: Record<string, string | true>, more: unknown) => Record<string, unknown> | null;
  holds?: 'line' | 'blocks';
  split?: (inside: string) => { text: string; more?: object };
}) {
  return {
    markdownTokenName: `container-${name}`,
    markdownTokenizer: containerTokenizer(name, holds, split),
    parseMarkdown: (token: MarkdownToken, helpers: MarkdownParseHelpers): JSONContent => {
      const attrs = read(String(token.words ?? ''), (token.attributes ?? {}) as Record<string, string | true>, token.more);
      const inside = holds === 'line' ? helpers.parseInline(token.tokens ?? []) : helpers.parseChildren(token.tokens ?? []);
      // Not enough said to make one: what was inside stays.
      if (!attrs) return helpers.createNode('paragraph', {}, holds === 'line' ? inside : []);
      return helpers.createNode(node, attrs, holds === 'blocks' && !inside.length ? [{ type: 'paragraph' }] : inside);
    },
    renderMarkdown: (json: JSONContent, helpers: MarkdownRendererHelpers) => {
      const attrs = json.attrs ?? {};
      return writeContainer(name, words?.(attrs) ?? '', attributes(attrs), helpers.renderChildren(json.content ?? [], holds === 'blocks' ? '\n\n' : ''));
    },
  };
}

// --- Galleries ---------------------------------------------------------------------

/** Rows of up to three, and never one picture alone under a full row. */
export function rowsOf<T>(pictures: T[]): T[][] {
  const rows: T[][] = [];
  pictures.forEach((picture, index) => {
    const lone = pictures.length > 1 && pictures.length % 3 === 1 && index === pictures.length - 2;
    const row = Math.floor((index + (lone ? 1 : 0)) / 3);
    (rows[row] ??= []).push(picture);
  });
  return rows;
}

const picturesIn = (element: Element): Picture[] => [...element.querySelectorAll('img')].flatMap((image) => {
  const src = image.getAttribute('src');
  const said = text(image.closest('.kg-gallery-image') ?? image, '.kg-gallery-caption');
  return src ? [{ src, alt: image.getAttribute('alt') ?? '', ...sizeOf(image), ...(said ? { said } : {}) }] : [];
});

export const GalleryNode = Node.create({
  name: 'gallery',
  group: 'block',
  content: 'inline*',
  isolating: true,
  draggable: true,

  addAttributes: () => ({ pictures: own<Picture[]>([]), width: own<Width>('wide'), ...labelled }),

  parseHTML: () => [{
    tag: 'figure',
    priority: 90,
    contentElement: captionOf,
    getAttrs: (element) => {
      const pictures = picturesIn(element);
      const said = element.matches('.kg-gallery-card');
      return said && pictures.length ? { pictures, width: widthOf(element, 'wide'), label: labelIn(element) } : false;
    },
  }],

  renderHTML({ node }) {
    const { pictures, width, label } = node.attrs as { pictures: Picture[]; width: Width; label: string };
    const image = ({ src, alt, w, h, said: under }: Picture) =>
      // A row is as high as its pictures are when they fill it side by side.
      ['div', { class: 'kg-gallery-image', ...(w && h ? { style: `flex:${Math.round((w / h) * 1000) / 1000} 1 0` } : {}) }, ['img', { src, alt, loading: 'lazy', ...(w && h ? { width: w, height: h } : {}) }], ...(under ? [['p', { class: 'kg-gallery-caption' }, under]] : [])];
    const rows = rowsOf(pictures).map((row) => ['div', { class: 'kg-gallery-row' }, ...row.map(image)]);
    const said = node.childCount > 0 || Boolean(label);
    const box = { ...idOf(label), class: classes('kg-card', 'kg-gallery-card', widthClass(width), said && 'kg-card-hascaption') };
    const inside = ['div', { class: 'kg-gallery-container' }, ...rows];
    return (said ? ['figure', box, inside, ['figcaption', 0]] : ['figure', box, inside]) as never;
  },

  ...container('gallery', 'gallery', {
    attributes: () => ({}),
    split: (inside) => {
      const { pictures, rest } = readPictures(inside);
      return { text: rest, more: pictures };
    },
    read: (_words, { regular, full, label }, pictures) => (Array.isArray(pictures) && pictures.length
      ? { pictures: pictures.map((picture: Pick<Picture, 'src' | 'alt' | 'said'>) => ({ ...picture, w: null, h: null })), width: full ? 'full' : regular ? 'regular' : 'wide', label: string(label) } : null),
  }),
  renderMarkdown: (json: JSONContent, helpers: MarkdownRendererHelpers) => {
    const { pictures = [], width = 'wide', label } = (json.attrs ?? {}) as { pictures?: Picture[]; width?: Width; label?: string };
    const inside = [pictures.map(({ src, alt, said }) => writePicture(src, alt, said)).join('\n'), helpers.renderChildren(json.content ?? [])].filter(Boolean).join('\n\n');
    return writeContainer('gallery', '', { ...(width === 'wide' ? {} : { [width]: true }), label }, inside);
  },
});

// --- Films and sound -----------------------------------------------------------------

/** Ghost puts an empty picture in `poster` and the real one beside it. */
const posterOf = (video: Element, box: Element | null) => {
  const poster = box?.getAttribute('data-kg-custom-thumbnail') || box?.getAttribute('data-kg-thumbnail') || video.getAttribute('poster') || '';
  return /spacergif\.org|\/spacer\.(?:png|gif)/u.test(poster) ? '' : poster;
};
const sourceOf = (media: Element) => media.getAttribute('src') || media.querySelector('source[src]')?.getAttribute('src') || '';

export const VideoNode = Node.create({
  name: 'video',
  group: 'block',
  content: 'inline*',
  isolating: true,
  draggable: true,

  addAttributes: () => ({
    src: own(''),
    poster: own(''),
    w: own<number | null>(null),
    h: own<number | null>(null),
    width: own<Width>('regular'),
    /** Plays by itself, over and over, without a sound: a picture that moves. */
    loop: own(false),
    ...labelled,
  }),

  parseHTML() {
    const read = (video: Element | null, box: Element | null) => {
      const src = video && sourceOf(video);
      return src ? { src, poster: posterOf(video, box), ...sizeOf(video), width: widthOf(box), loop: video.hasAttribute('loop') && video.hasAttribute('autoplay'), label: labelIn(box) } : false;
    };
    return [
      { tag: 'figure', priority: 90, contentElement: captionOf, getAttrs: (element) => read(element.querySelector('video'), element) },
      { tag: 'video', priority: 80, contentElement: nothing, getAttrs: (element) => read(element, null) },
    ];
  },

  renderHTML({ node }) {
    const { src, poster, w, h, width, loop, label } = node.attrs as { src: string; poster: string; w: number | null; h: number | null; width: Width; loop: boolean; label: string };
    const video = ['div', { class: 'kg-video-container' }, ['video', {
      src, ...(poster ? { poster } : {}), ...(w && h ? { width: w, height: h } : {}), playsinline: '', preload: 'metadata',
      ...(loop ? { loop: '', autoplay: '', muted: '' } : { controls: '' }),
    }]];
    const said = node.childCount > 0 || Boolean(label);
    const box = { ...idOf(label), class: classes('kg-card', 'kg-video-card', widthClass(width), said && 'kg-card-hascaption') };
    return (said ? ['figure', box, video, ['figcaption', 0]] : ['figure', box, video]) as never;
  },

  ...container('video', 'video', {
    attributes: ({ src, poster, width, loop, label }) => ({ src: string(src), poster: string(poster), [width === 'full' ? 'full' : 'wide']: width === 'wide' || width === 'full', loop: loop === true, label: string(label) }),
    read: (_words, { src, poster, wide, full, loop, label }) => (string(src) ? { src: string(src), poster: string(poster), width: full ? 'full' : wide ? 'wide' : 'regular', loop: Boolean(loop), label: string(label) } : null),
  }),
});

export const AudioNode = Node.create({
  name: 'audio',
  group: 'block',
  // Its title.
  content: 'inline*',
  isolating: true,
  draggable: true,

  addAttributes: () => ({ src: own(''), cover: own('') }),

  parseHTML() {
    const read = (element: Element) => {
      const audio = element.matches('audio') ? element : element.querySelector('audio');
      const src = audio && sourceOf(audio);
      const cover = element.querySelector('img.kg-audio-thumbnail:not(.kg-audio-hide)')?.getAttribute('src') ?? '';
      return src ? { src, cover } : false;
    };
    const title = (element: globalThis.Node) => (element as HTMLElement).querySelector<HTMLElement>('.kg-audio-title, figcaption') ?? nothing(element);
    return [
      { tag: 'figure', priority: 89, contentElement: title, getAttrs: read },
      { tag: 'div.kg-audio-card', priority: 90, contentElement: title, getAttrs: read },
      { tag: 'audio', priority: 80, contentElement: nothing, getAttrs: read },
    ];
  },

  renderHTML({ node }) {
    const { src, cover } = node.attrs as { src: string; cover: string };
    return ['div', { class: 'kg-card kg-audio-card' },
      ...(cover ? [['img', { src: cover, alt: '', class: 'kg-audio-thumbnail' }]] : []),
      ['div', { class: 'kg-audio-player-container' }, ['div', { class: 'kg-audio-title' }, 0], ['audio', { src, controls: '', preload: 'metadata' }]],
    ] as never;
  },

  ...container('audio', 'audio', {
    attributes: ({ src, cover }) => ({ src: string(src), cover: string(cover) }),
    read: (_words, { src, cover }) => (string(src) ? { src: string(src), cover: string(cover) } : null),
  }),
});

// --- Files to take away -----------------------------------------------------------------

export interface FileFace { src: string; name: string; size: number }

export interface FileOptions {
  /** What a reader takes it from, when that says more than its own address. */
  link: (src: string, name: string) => string;
  /** And its own address out of that. */
  source: (link: string) => string;
}

export const FileNode = Node.create<FileOptions>({
  name: 'file',
  group: 'block',
  // Its title.
  content: 'text*',
  marks: '',
  isolating: true,
  draggable: true,

  addOptions: () => ({ link: (src) => src, source: (link) => link }),

  addAttributes: () => ({ src: own(''), name: own(''), size: own(0) }),

  parseHTML() { return [{
    tag: 'div.kg-file-card',
    priority: 90,
    contentElement: (element) => (element as HTMLElement).querySelector<HTMLElement>('.kg-file-card-title') ?? nothing(element),
    getAttrs: (element) => {
      const link = element.querySelector('a[href]');
      const href = link?.getAttribute('href');
      if (!href) return false;
      const name = link!.getAttribute('download') || text(element, '.kg-file-card-filename') || nameAt(href);
      return { src: this.options.source(href), name, size: sizeFrom(text(element, '.kg-file-card-filesize')) };
    },
  }]; },

  renderHTML({ node }) {
    const face = node.attrs as FileFace;
    return ['div', { class: 'kg-card kg-file-card' }, ['a', { class: 'kg-file-card-container', href: this.options.link(face.src, face.name), download: face.name || nameAt(face.src) },
      ['div', { class: 'kg-file-card-contents' },
        ['div', { class: 'kg-file-card-title' }, 0],
        ['div', { class: 'kg-file-card-metadata' }, ['span', { class: 'kg-file-card-filesize' }, aboutFile(face)]]],
    ]] as never;
  },

  ...container('file', 'file', {
    attributes: ({ src, name, size }) => ({ src: string(src), name: string(name), size: Number(size) || null }),
    read: (_words, { src, name, size }) => (string(src) ? { src: string(src), name: string(name) || nameAt(string(src)), size: count(size) ?? 0 } : null),
  }),
});

// --- Pages from elsewhere --------------------------------------------------------------

/** An address as it is said. */
export const bareUrl = (url: string): string => url.replace(/^https?:\/\/(?:www\.)?/iu, '').replace(/\/$/u, '');

export interface LinkFace { title: string; description: string; icon: string; site: string; author: string; image: string }

export const BookmarkNode = Node.create({
  name: 'bookmark',
  group: 'block',
  content: 'inline*',
  isolating: true,
  draggable: true,

  addAttributes: () => ({ url: own(''), title: own(''), description: own(''), icon: own(''), site: own(''), author: own(''), image: own('') }),

  parseHTML: () => [{
    tag: 'figure.kg-bookmark-card',
    priority: 95,
    contentElement: captionOf,
    getAttrs: (element) => {
      const url = element.querySelector('a.kg-bookmark-container')?.getAttribute('href');
      if (!url) return false;
      const picture = (selector: string) => element.querySelector(selector)?.getAttribute('src') ?? '';
      return {
        url,
        title: text(element, '.kg-bookmark-title'),
        description: text(element, '.kg-bookmark-description'),
        icon: picture('img.kg-bookmark-icon'),
        // Ghost's names for the two are the wrong way round.
        site: text(element, '.kg-bookmark-author'),
        author: text(element, '.kg-bookmark-publisher'),
        image: picture('.kg-bookmark-thumbnail img'),
      };
    },
  }],

  renderHTML({ node }) {
    const { url, title, description, icon, site, author, image } = node.attrs as { url: string } & LinkFace;
    const card = ['a', { class: 'kg-bookmark-container', href: url },
      ['div', { class: 'kg-bookmark-content' },
        ['div', { class: 'kg-bookmark-title' }, title || bareUrl(url)],
        ...(description ? [['div', { class: 'kg-bookmark-description' }, description]] : []),
        ['div', { class: 'kg-bookmark-metadata' },
          ...(icon ? [['img', { class: 'kg-bookmark-icon', src: icon, alt: '' }]] : []),
          ['span', { class: 'kg-bookmark-author' }, site || (URL.parse(url)?.hostname.replace(/^www\./u, '') ?? '')],
          ...(author ? [['span', { class: 'kg-bookmark-publisher' }, author]] : [])]],
      ...(image ? [['div', { class: 'kg-bookmark-thumbnail' }, ['img', { src: image, alt: '', loading: 'lazy' }]]] : []),
    ];
    const box = { class: classes('kg-card', 'kg-bookmark-card', node.childCount > 0 && 'kg-card-hascaption') };
    return (node.childCount ? ['figure', box, card, ['figcaption', 0]] : ['figure', box, card]) as never;
  },

  ...container('bookmark', 'bookmark', {
    attributes: ({ url, title, description, icon, site, author, image }) => ({ url, title, description, site, author, icon, image }) as Attributes,
    read: (_words, given) => (string(given.url)
      ? Object.fromEntries(['url', 'title', 'description', 'icon', 'site', 'author', 'image'].map((name) => [name, string(given[name])])) : null),
  }),
});

export const EmbedNode = Node.create({
  name: 'embed',
  group: 'block',
  content: 'inline*',
  isolating: true,
  draggable: true,

  addAttributes: () => ({ src: own(''), title: own(''), w: own<number | null>(null), h: own<number | null>(null), width: own<Width>('regular') }),

  parseHTML() {
    const read = (frame: Element | null, box: Element | null) => {
      const src = (frame?.getAttribute('src') ?? '').replace(/^\/\//u, 'https://').replace(/^http:/u, 'https:');
      // A song has a block of its own.
      if (!isFrameable(src) || appleMusicId(src)) return false;
      const { w, h } = sizeOf(frame!);
      // A width in the style and none on the frame: the style is what was seen.
      const styled = (name: 'width' | 'height' | 'maxWidth') => (/^\d+(?:\.\d+)?px$/u.test((frame as HTMLElement).style[name]) ? Number.parseInt((frame as HTMLElement).style[name], 10) : null);
      return {
        src, title: frame!.getAttribute('title') ?? '', width: widthOf(box),
        ...(isFilm(src) ? { w: 16, h: 9 } : { w: styled('maxWidth') ?? w ?? styled('width'), h: styled('height') ?? h }),
      };
    };
    return [
      { tag: 'figure', priority: 88, contentElement: captionOf, getAttrs: (element) => read(element.querySelector('iframe'), element) },
      { tag: 'iframe', priority: 80, contentElement: nothing, getAttrs: (element) => read(element, null) },
    ];
  },

  renderHTML({ node }) {
    const { src, title, w, h, width } = node.attrs as { src: string; title: string; w: number | null; h: number | null; width: Width };
    const frame = ['iframe', {
      src, ...(title ? { title } : {}), loading: 'lazy', allowfullscreen: '', frameborder: '0', style: frameStyle({ src, w, h }),
      allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture', referrerpolicy: 'strict-origin-when-cross-origin',
    }];
    const box = { class: classes('kg-card', 'kg-embed-card', widthClass(width), node.childCount > 0 && 'kg-card-hascaption') };
    return (node.childCount ? ['figure', box, frame, ['figcaption', 0]] : ['figure', box, frame]) as never;
  },

  ...container('embed', 'embed', {
    attributes: ({ src, title, w, h, width }) => ({
      src: string(src), title: string(title), ...(isFilm(string(src)) ? {} : { maxwidth: w as number | null, height: h as number | null }),
      [width === 'full' ? 'full' : 'wide']: width === 'wide' || width === 'full',
    }),
    read: (_words, { src, title, maxwidth, height, wide, full }) => (isFrameable(string(src)) ? {
      src: string(src), title: string(title), width: full ? 'full' : wide ? 'wide' : 'regular',
      ...(isFilm(string(src)) ? { w: 16, h: 9 } : { w: count(maxwidth), h: count(height) }),
    } : null),
  }),
});

/** A film keeps its shape, anything else its height. */
export const frameStyle = ({ src, w, h }: { src: string; w: number | null; h: number | null }) =>
  (isFilm(src) || (w && h && w <= 16) ? `display:block;width:100%;height:auto;aspect-ratio:${w ?? 16}/${h ?? 9};border:0`
    : `display:block;width:100%;${w ? `max-width:${w}px;` : ''}height:${h ?? 400}px;border:0`);

// --- Set apart from the text --------------------------------------------------------------

export const CALLOUT_COLORS = ['grey', 'blue', 'green', 'yellow', 'red', 'pink', 'purple'] as const;
export type CalloutColor = typeof CALLOUT_COLORS[number];
const calloutColor = (value: unknown): CalloutColor => (CALLOUT_COLORS.includes(value as CalloutColor) ? value as CalloutColor : 'grey');

export const CalloutNode = Node.create({
  name: 'callout',
  group: 'block',
  content: 'inline*',
  isolating: true,
  draggable: true,

  addAttributes: () => ({ emoji: own('💡'), color: own<CalloutColor>('grey') }),

  parseHTML: () => [{
    tag: 'div.kg-callout-card',
    priority: 90,
    contentElement: (element) => (element as HTMLElement).querySelector<HTMLElement>('.kg-callout-text') ?? nothing(element),
    getAttrs: (element) => ({ emoji: text(element, '.kg-callout-emoji'), color: calloutColor(element.className.match(/kg-callout-card-(\w+)/u)?.[1]) }),
  }],

  renderHTML({ node }) {
    const { emoji, color } = node.attrs as { emoji: string; color: CalloutColor };
    return ['div', { class: `kg-card kg-callout-card kg-callout-card-${color}` },
      ...(emoji ? [['div', { class: 'kg-callout-emoji' }, emoji]] : []), ['div', { class: 'kg-callout-text' }, 0]] as never;
  },

  ...container('callout', 'callout', {
    words: ({ emoji }) => string(emoji),
    attributes: ({ color }) => ({ color: color === 'grey' ? null : string(color) }),
    read: (words, { color }) => ({ emoji: words, color: calloutColor(color) }),
  }),
});

export const ToggleNode = Node.create({
  name: 'toggle',
  group: 'block',
  content: 'block+',
  isolating: true,
  draggable: true,

  addAttributes: () => ({ summary: own('') }),

  parseHTML() {
    const rest = (node: globalThis.Node) => {
      const element = node as HTMLElement;
      const inside = element.querySelector<HTMLElement>(':scope > .kg-toggle-content');
      if (inside) return inside;
      const box = nothing(element);
      box.append(...[...element.childNodes].filter((child) => child.nodeName !== 'SUMMARY').map((child) => child.cloneNode(true)));
      return box;
    };
    return [
      { tag: 'div.kg-toggle-card', priority: 90, contentElement: rest, getAttrs: (element) => ({ summary: text(element, '.kg-toggle-heading-text') }) },
      { tag: 'details', priority: 90, contentElement: rest, getAttrs: (element) => ({ summary: text(element, 'summary') }) },
    ];
  },

  renderHTML: ({ node }) => ['details', { class: 'kg-card kg-toggle-card' },
    ['summary', { class: 'kg-toggle-heading' }, ['span', { class: 'kg-toggle-heading-text' }, String(node.attrs.summary)]],
    ['div', { class: 'kg-toggle-content' }, 0]] as never,

  ...container('toggle', 'toggle', {
    holds: 'blocks',
    words: ({ summary }) => string(summary).replace(/\{/gu, '｛'),
    attributes: () => ({}),
    read: (words) => ({ summary: words }),
  }),
});

export const ButtonNode = Node.create({
  name: 'button',
  group: 'block',
  content: 'text*',
  marks: '',
  isolating: true,
  draggable: true,

  addAttributes: () => ({ href: own(''), align: own<'left' | 'center'>('center') }),

  parseHTML: () => [{
    tag: 'div.kg-button-card',
    priority: 90,
    contentElement: (element) => (element as HTMLElement).querySelector<HTMLElement>('a') ?? nothing(element),
    getAttrs: (element) => ({ href: element.querySelector('a')?.getAttribute('href') ?? '', align: element.classList.contains('kg-align-left') ? 'left' : 'center' }),
  }],

  renderHTML: ({ node }) => ['div', { class: `kg-card kg-button-card kg-align-${node.attrs.align === 'left' ? 'left' : 'center'}` },
    ['a', { href: String(node.attrs.href), class: 'kg-btn kg-btn-accent' }, 0]] as never,

  ...container('button', 'button', {
    attributes: ({ href, align }) => ({ href: string(href), left: align === 'left' }),
    read: (_words, { href, left }) => ({ href: string(href), align: flag(left) ? 'left' : 'center' }),
  }),
});

export const cardNodes = (files: Partial<FileOptions> = {}) => [GalleryNode, VideoNode, AudioNode, FileNode.configure(files), BookmarkNode, EmbedNode, CalloutNode, ToggleNode, ButtonNode];
/** Blocks whose content is the line under or in them. Enter leaves one, and none of them is an empty line. A `widget` is a block for what @tuuhub/inkstone/widgets makes, which is yours to bring. */
export const LINED = new Set(['figure', 'gallery', 'video', 'audio', 'file', 'bookmark', 'embed', 'widget', 'callout', 'button']);
export const CAPTIONED = new Set(['figure', 'gallery', 'video', 'bookmark', 'embed', 'widget']);
