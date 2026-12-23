// A text for paper. What moves, plays or folds on a page stands still on a
// sheet: a film is its first picture, a sound its name, and both lead to where
// they are.

import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['childNode'];
export type Element = DefaultTreeAdapterMap['element'];

export const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
export const isElement = (node: Node): node is Element => 'tagName' in node;
export const attr = (element: Element, name: string): string => element.attrs.find((one) => one.name === name)?.value ?? '';
export const has = (element: Element, name: string): boolean => attr(element, 'class').split(/\s+/u).includes(name);
export const wordsOf = (node: Node): string => ('value' in node ? node.value : 'childNodes' in node ? node.childNodes.map(wordsOf).join('') : '');
/** The first one inside for which this holds. */
export function find(element: Element, is: (one: Element) => boolean): Element | null {
  for (const child of element.childNodes) {
    if (!isElement(child)) continue;
    const found = is(child) ? child : find(child, is);
    if (found) return found;
  }
  return null;
}
export const byClass = (element: Element, name: string): Element | null => find(element, (one) => has(one, name));
export const byTag = (element: Element, name: string): Element | null => find(element, (one) => one.tagName === name);

const WITHOUT_END = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** Says something else in place of an element, or null where it stays. `inside`: what is in it, gone through the same way. */
export type Turn = (element: Element, inside: () => string) => string | null;

/** Some HTML with parts of it said another way. */
export function turned(html: string, turn: Turn): string {
  const write = (node: Node): string => {
    if (!isElement(node)) {
      // The words of a style or script are not text.
      if ('value' in node) return node.parentNode && 'tagName' in node.parentNode && /^(?:style|script)$/u.test(node.parentNode.tagName) ? node.value : escape(node.value);
      return '';
    }
    const inside = () => node.childNodes.map(write).join('');
    return turn(node, inside) ?? opened(node) + (WITHOUT_END.has(node.tagName) ? '' : `${inside()}</${node.tagName}>`);
  };
  return parseFragment(html).childNodes.map(write).join('');
}
export const opened = ({ tagName, attrs }: Element, more: Record<string, string> = {}): string => {
  const all = { ...Object.fromEntries(attrs.map(({ prefix, name, value }) => [prefix ? `${prefix}:${name}` : name, value])), ...more };
  return `<${tagName}${Object.entries(all).map(([name, value]) => ` ${name}="${escape(value)}"`).join('')}>`;
};
export const whole = (element: Element): string => serialize({ nodeName: '#document-fragment', childNodes: [element] } as never);

/** A file that is kept here has no name but its kind. */
const bare = (address: string) => { const url = URL.parse(address); const [, kind] = url?.pathname.match(/\/media\/[a-f0-9]{32}\.(\w+)$/u) ?? []; return kind ? kind.toUpperCase() : url ? `${url.hostname.replace(/^www\./u, '')}${url.pathname.replace(/\/$/u, '')}` : address; };
export const link = (href: string, words: string): string => (/^https?:/u.test(href) ? `<a href="${escape(href)}">${escape(words || bare(href))}</a>` : escape(words));

/** What an embedded page is as one that can be opened. */
const pageOf = (src: string): string => {
  const [, film] = src.match(/^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})/u) ?? [];
  return film ? `https://www.youtube.com/watch?v=${film}` : src;
};

/** There from the start, and not once somebody comes near. */
const now = (element: Element): Element => ({ ...element, attrs: element.attrs.filter(({ name }) => name !== 'loading') });

/** What cannot be on paper. `runs`: widgets stay, for a browser that draws them before it prints. */
export const still = (runs: boolean): Turn => (element, inside) => {
  // How a text is read out.
  if (element.attrs.some(({ name }) => name === 'data-speech')) return '';
  switch (element.tagName) {
    case 'video': {
      const poster = attr(element, 'poster');
      const src = attr(element, 'src') || attr(byTag(element, 'source') ?? element, 'src');
      // With a picture of it there is no need to say where it is.
      return poster ? `<a href="${escape(src)}"><img src="${escape(poster)}" alt=""${attr(element, 'width') ? ` width="${escape(attr(element, 'width'))}" height="${escape(attr(element, 'height'))}"` : ''}></a>` : `<p class="leads">${link(src, '')}</p>`;
    }
    case 'audio': return '';
    case 'iframe': {
      if (attr(element, 'data-widget') && runs) return `${opened(now(element))}</iframe>`;
      const src = attr(element, 'src');
      return src ? `<p class="leads">${link(pageOf(src), attr(element, 'title'))}</p>` : '';
    }
    case 'details': return `${opened(element, { open: '' })}${inside()}</details>`;
    // All of them have to be there when it is printed.
    case 'img': return opened(now(element));
    case 'div':
      if (has(element, 'kg-audio-card')) {
        const src = attr(byTag(element, 'audio') ?? element, 'src');
        const title = byClass(element, 'kg-audio-title');
        return `<p class="leads">${link(src, title ? wordsOf(title).trim() : '')}</p>`;
      }
      return null;
    default: return null;
  }
};
/** One after the other: what the first leaves as it is, the next may turn. */
export const either = (...turns: Turn[]): Turn => (element, inside) => { for (const turn of turns) { const said = turn(element, inside); if (said !== null) return said; } return null; };
