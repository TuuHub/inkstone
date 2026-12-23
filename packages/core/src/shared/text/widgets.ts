// A widget in a text: where what was written lies, a line under it, and how much
// room it gets. The page that runs is at the same name under `/widget/`.

import { Node } from '@tiptap/core';

import { captionOf, container, idOf, labelIn, labelled, own, widthClass, widthOf, classes, type Width } from './cards.ts';

/**
 * Widths at which it is looked at once, to know how tall it is at any. In pairs
 * where layouts change at once, as at 640 with Tailwind.
 */
export const WIDGET_WIDTHS = [260, 320, 400, 500, 599, 600, 639, 640, 767, 768, 900] as const;
const SOURCE = /\/(?:media|widget)\/([a-f0-9]{32}\.(?:jsx|html))(?:[?#].*)?$/u;
export const widgetName = (src: string): string | null => src.match(SOURCE)?.[1] ?? null;
/** Where it runs. */
export const widgetPage = (src: string): string => src.replace(/\/media\/(?=[^/]+$)/u, '/widget/');

/**
 * The room it takes, for any page and without a script there: in between the
 * widths it was looked at, in proportion. One that has no height of its own
 * gets the shape of a film.
 */
export function widgetRoom(sizes: readonly number[] | null | undefined, height: number | null = null): string {
  if (height) return `height:${height}px`;
  if (!sizes || sizes.length !== WIDGET_WIDTHS.length) return 'height:auto;aspect-ratio:16/9';
  const steps = WIDGET_WIDTHS.slice(1).flatMap((width, index) => {
    const [from, more] = [WIDGET_WIDTHS[index]!, sizes[index + 1]! - sizes[index]!];
    if (!more) return [];
    const slope = Number((more / (width - from)).toFixed(4));
    // A drawing goes on growing with the page.
    const room = index === WIDGET_WIDTHS.length - 2 && more > 0 ? `max(0px,100cqw - ${from}px)` : `clamp(0px,100cqw - ${from}px,${width - from}px)`;
    return [`${slope}*${room}`];
  });
  return `height:${steps.length ? `calc(${[`${sizes[0]}px`, ...steps].join(' + ')})` : `${sizes[0]}px`}`;
}

export const WIDGET_SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';

/** Gives every widget in some HTML its room. `known`: how tall one is, by name. */
export const withRoom = (html: string, known: (name: string) => number[] | null): string =>
  html.replace(/<iframe data-widget="([^"]+)"(?: data-height="(\d+)")?/gu, (tag, name: string, height?: string) => {
    const sizes = known(name);
    // The attribute is for a page that does not know how to count.
    return `${tag}${sizes && !sizes.length && !height ? ' data-fills' : ''} height="${height ?? sizes?.[2] ?? 360}" style="display:block;width:100%;border:0;${widgetRoom(sizes, height ? Number(height) : null)}"`;
  });

export const WidgetNode = Node.create({
  name: 'widget',
  group: 'block',
  content: 'inline*',
  isolating: true,
  draggable: true,

  addAttributes: () => ({ src: own(''), title: own(''), height: own<number | null>(null), width: own<Width>('regular'), ...labelled }),

  parseHTML() {
    const read = (frame: Element | null, box: Element | null) => {
      const src = (frame?.getAttribute('src') ?? '').replace(/[?#].*$/u, '');
      if (!frame?.hasAttribute('data-widget') || !widgetName(src)) return false;
      return { src: src.replace(/\/widget\/(?=[^/]+$)/u, '/media/'), title: frame.getAttribute('title') ?? '', height: Number(frame.getAttribute('data-height')) || null, width: widthOf(box), label: labelIn(box) };
    };
    return [
      { tag: 'figure', priority: 90, contentElement: captionOf, getAttrs: (element) => read(element.querySelector('iframe'), element) },
      { tag: 'iframe', priority: 90, contentElement: (element) => element.ownerDocument!.createElement('div'), getAttrs: (element) => read(element, null) },
    ];
  },

  renderHTML({ node }) {
    const { src, title, height, width, label } = node.attrs as { src: string; title: string; height: number | null; width: Width; label: string };
    const frame = ['iframe', { 'data-widget': widgetName(src) ?? '', ...(height ? { 'data-height': height } : {}), src: widgetPage(src), title, loading: 'lazy', sandbox: WIDGET_SANDBOX }];
    const said = node.childCount > 0 || Boolean(label);
    const box = { ...idOf(label), style: 'container-type:inline-size', class: classes('kg-card', 'kg-widget-card', widthClass(width), said && 'kg-card-hascaption') };
    return (said ? ['figure', box, frame, ['figcaption', 0]] : ['figure', box, frame]) as never;
  },

  ...container('widget', 'widget', {
    attributes: ({ src, title, height, width, label }) => ({
      src: String(src ?? ''), title: String(title ?? ''), ...(height ? { height: Number(height) } : {}),
      [width === 'full' ? 'full' : 'wide']: width === 'wide' || width === 'full', label: String(label ?? ''),
    }),
    read: (_words, { src, title, height, wide, full, label }) => (typeof src === 'string' && widgetName(src) ? {
      src: src.replace(/\/widget\/(?=[^/]+$)/u, '/media/'), title: typeof title === 'string' ? title : '', height: Number.parseInt(String(height), 10) || null, width: full ? 'full' : wide ? 'wide' : 'regular', label: typeof label === 'string' ? label : '',
    } : null),
  }),
});
