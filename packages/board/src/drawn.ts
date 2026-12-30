// What one browser drew of a board, for the page that readers get. It is HTML, and
// comes from whoever drew it: so it is looked through before it is kept.

import { parseFragment, serialize, type DefaultTreeAdapterTypes } from 'parse5';

/** How far it reaches. */
export interface Reach { x: number; y: number; width: number; height: number }
export interface Drawn { html: string; all: Reach }

/** Of more bytes than this it is not kept, and each reader draws the board: at the edge no row holds more than two million. */
const LONGEST = 1_500_000;
/** What runs, fetches or changes the page around it by itself, and what a page reads otherwise than a tree is written. None of it is ever drawn. */
const NEVER = new Set([
  'script', 'iframe', 'frame', 'object', 'embed', 'applet', 'base', 'meta', 'link', 'style', 'form', 'template', 'video', 'audio', 'portal',
  'animate', 'animatetransform', 'animatemotion', 'set', 'noscript', 'textarea', 'xmp', 'plaintext', 'noembed', 'noframes', 'listing', 'select', 'title',
]);
const LEADS = new Set(['href', 'src', 'action', 'formaction', 'data', 'poster', 'srcset', 'background']);
const SAFE = /^(?:https?:|mailto:|\/|#|data:image\/(?!svg))/u;
const near = (value: string) => value.replace(/[\u0000- ]/gu, '').toLowerCase();

function clean(nodes: DefaultTreeAdapterTypes.ChildNode[]): boolean {
  const left = [...nodes];
  for (let node = left.pop(); node; node = left.pop()) {
    if (node.nodeName === '#text') continue;
    if (!('tagName' in node) || NEVER.has(node.tagName.toLowerCase())) return false;
    for (const { name, prefix, value } of node.attrs) {
      const called = name.toLowerCase();
      if (called.startsWith('on') || called === 'srcdoc') return false;
      if ((LEADS.has(called) || prefix === 'xlink') && !SAFE.test(near(value))) return false;
    }
    left.push(...node.childNodes);
  }
  return true;
}

/** What was said to have been drawn, if it can stand in a page. Written anew, so that all that was opened in it is closed. */
export function drawnFrom(said: unknown): Drawn | null {
  if (typeof said !== 'object' || said === null) return null;
  const { html, all } = said as { html?: unknown; all?: unknown };
  if (typeof html !== 'string' || html.length > LONGEST || typeof all !== 'object' || all === null) return null;
  const { x, y, width, height } = all as Partial<Reach>;
  if (![x, y, width, height].every(Number.isFinite)) return null;
  const read = parseFragment(html);
  const [one] = read.childNodes;
  if (read.childNodes.length !== 1 || !one || !('tagName' in one) || one.tagName !== 'div' || !clean(read.childNodes)) return null;
  const written = serialize(read);
  // One that is read otherwise each time could be anything the next.
  if (new TextEncoder().encode(written).length > LONGEST) return null;
  return serialize(parseFragment(written)) === written ? { html: written, all: { x: x!, y: y!, width: width!, height: height! } } : null;
}
