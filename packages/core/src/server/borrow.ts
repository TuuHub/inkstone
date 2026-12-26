// A draft in the site's own look, with nothing asked of the site: a page of a
// post that readers already have is fetched, and the draft takes that post's
// place in it. What cannot be told apart stays as it was.

import { defaultTreeAdapter as tree, html as names, parse, parseFragment, serialize, type DefaultTreeAdapterMap as Map5 } from 'parse5';

import { codeHtml } from '../shared/text/code.ts';
import { withFootnotes } from '../../../text/src/footnotes.ts';
import { AS_IT_IS } from './reader.ts';

type Node = Map5['node'];
type Parent = Map5['parentNode'];
type Element = Map5['element'];
type Child = Map5['childNode'];

/** What is looked for in the page, and what comes in its place. */
export interface Said {
  title: string;
  html: string;
  description: string;
  publishedAt: string;
  /** Where the writer is. */
  zone?: string;
  shareImage: string;
  lang: string;
}

/**
 * The page has no scripts of its own any more, so that whether it is dark is
 * said here, in the ways that themes have for it. The frame's name keeps that,
 * and how far down it was read: a page that is nobody has nowhere else to.
 */
export const WEAR = `{let [look,down=0]=name.split('@');
const wear=(said)=>{if(!/^inkstone:(light|dark)$/.test(said))return;name=look=said;const now=said.slice(9),other=now==='dark'?'light':'dark';
for(const e of[document.documentElement,document.body]){e.classList.remove(other);e.classList.add(now);for(const a of['data-theme','data-bs-theme','data-color-mode','data-color-scheme'])if(/^(light|dark|auto|system|)$/.test(e.getAttribute(a)??''))e.setAttribute(a,now)}};
wear(look);
const back=()=>{if(+down)scrollTo({top:+down,behavior:'instant'})};
addEventListener('DOMContentLoaded',back);addEventListener('load',back);
addEventListener('message',({data})=>{if(data==='inkstone:changed'){name=look+'@'+Math.round(scrollY);location.reload()}else wear(data)});
parent.postMessage('inkstone:ready','*')}`;

const isElement = (node: Node): node is Element => tree.isElementNode(node);
const childrenOf = (node: Node): Child[] => ('childNodes' in node ? node.childNodes : []);
const attr = (element: Element, name: string) => element.attrs.find((one) => one.name === name)?.value;
const setAttr = (element: Element, name: string, value: string) => {
  const has = element.attrs.find((one) => one.name === name);
  if (has) has.value = value; else element.attrs.push({ name, value });
};
const dropAttr = (element: Element, ...gone: string[]) => { element.attrs = element.attrs.filter(({ name }) => !gone.includes(name)); };
const plain = (text: string) => text.replace(/\s+/gu, ' ').trim();
const SILENT = new Set(['script', 'style', 'template']);
const rawText = (node: Node): string => (tree.isTextNode(node) ? node.value : isElement(node) && SILENT.has(node.tagName) ? '' : childrenOf(node).map(rawText).join(''));
const textOf = (node: Node) => plain(rawText(node));

/** Everything in it, itself first, but not what is in `but`. */
function* walk(node: Node, but?: Set<Node>): Generator<Node> {
  if (but?.has(node)) return;
  yield node;
  for (const child of [...childrenOf(node)]) yield* walk(child, but);
}
const elements = (node: Node, but?: Set<Node>): Element[] => [...walk(node, but)].filter(isElement);
const holds = (node: Node, inner: Node): boolean => {
  for (let at: Node | null = inner; at; at = 'parentNode' in at ? at.parentNode : null) if (at === node) return true;
  return false;
};
const fill = (parent: Parent, at: number, coming: Child[]) => {
  for (const child of coming) child.parentNode = parent;
  parent.childNodes.splice(at, 0, ...coming);
};

/** The box the text is in, and from which child to which. */
function placeOf(page: Node, was: Said): { box: Element; from: number; to: number } | null {
  const blocks = childrenOf(parseFragment(withFootnotes(was.html))).filter(isElement).map(textOf);
  const order = new Map<string, number>();
  blocks.forEach((text, index) => { if (text && text !== plain(was.title)) order.set(text, index); });
  const known = (child: Node) => isElement(child) && order.has(textOf(child));

  const all = elements(page);
  const mark = all.find((element) => attr(element, 'data-inkstone-release') !== undefined);
  let box = mark?.parentNode && isElement(mark.parentNode) ? mark.parentNode : null;
  if (!box) {
    let most = 0;
    for (const element of all) {
      // A list of posts may say how this one begins; the text itself says more of it.
      const found = [...new Set(element.childNodes.filter(known).map(textOf))].join('').length;
      if (found > most) [box, most] = [element, found];
    }
    const whole = [...order.keys()].join('').length;
    if (!box || most < Math.min(8, whole) || most < whole / 3) return null;
  }

  const kids = box.childNodes;
  let from = kids.findIndex(known);
  const isTop = (child: Child) => isElement(child) && (/^(?:header|nav|time)$/u.test(child.tagName) || elements(child).some((one) => one.tagName === 'h1') || (plain(was.title) !== '' && textOf(child).includes(plain(was.title))));
  if (from < 0) from = kids.findLastIndex(isTop) + 1;
  else {
    // What has no words, such as a picture, may stand before the first that has.
    let more = order.get(textOf(kids[from]!)) ?? 0;
    for (let at = from - 1; at >= 0; at -= 1) {
      const child = kids[at]!;
      if (!isElement(child)) continue;
      const isSheet = elements(child).some((one) => one.tagName === 'link' && attr(one, 'href')?.startsWith('data:'));
      if (isTop(child) || (!isSheet && more <= 0)) break;
      if (!isSheet) more -= 1;
      from = at;
    }
  }
  if (mark) {
    // Notes are put after everything else by the site.
    const last = kids.findLastIndex((child) => isElement(child) && (attr(child, 'data-footnotes') !== undefined || /\bfootnotes\b/u.test(attr(child, 'class') ?? '')));
    return { box, from, to: Math.max(kids.indexOf(mark), last) };
  }
  let to = kids.findLastIndex(known);
  // Code that the site has coloured, or anything else it draws in its own way.
  for (let more = blocks.length - 1 - (order.get(textOf(kids[to]!)) ?? 0), at = to + 1; at < kids.length && more > 0; at += 1) {
    const child = kids[at]!;
    if (!isElement(child)) continue;
    if (/^(?:nav|footer|aside|section|script|form)$/u.test(child.tagName)) break;
    more -= 1;
    to = at;
  }
  return { box, from, to };
}

/** A day in the ways that pages write one, as it is where the writer is and, as many a site does, in UTC. */
const daysOf = ({ publishedAt, zone = 'UTC' }: Said, lang: string): string[] => [...daysIn(publishedAt, lang, zone), ...daysIn(publishedAt, lang, 'UTC')];
const daysIn = (date: string, lang: string, timeZone: string): string[] => {
  const day = new Date(date);
  const iso = new Intl.DateTimeFormat('sv', { dateStyle: 'short', timeZone }).format(day);
  const styles = (['full', 'long', 'medium', 'short'] as const).flatMap((dateStyle) => [lang, 'en', 'en-GB'].map((locale) => new Intl.DateTimeFormat(locale, { dateStyle, timeZone }).format(day)));
  return [iso, iso.replaceAll('-', '/'), iso.replaceAll('-', '.'), ...styles];
};

/** The lists of what is in the text, one for a phone perhaps: an entry for each heading, made as the ones there are. */
function relist(page: Node, body: Set<Node>, ids: Set<string>, headings: Element[]): void {
  let links = elements(page, body).filter((element) => element.tagName === 'a' && ids.has(anchorOf(element) ?? ''));
  while (links.length) {
    const link = links[0]!;
    let entry = link;
    let list: Element | null = null;
    for (let at: Node | null = link.parentNode; at && isElement(at); at = at.parentNode) {
      if (at.tagName === 'li' && !list) entry = at;
      // The one that all the others are in.
      if (/^[uo]l$/u.test(at.tagName)) list = at;
    }
    list ??= link.parentNode && isElement(link.parentNode) ? link.parentNode : null;
    const mine = list ? links.filter((one) => holds(list, one)) : [link];
    links = links.filter((one) => !mine.includes(one));
    // Where there is more than links into the text, it is no such list.
    if (!list || !list.childNodes.filter(isElement).every((child) => mine.some((one) => holds(child, one)))) continue;
    const one = serialize({ ...parseFragment(''), childNodes: [entry] } as Parent);
    list.childNodes = [];
    fill(list, 0, headings.flatMap((heading) => {
      const next = parseFragment(one).childNodes[0]!;
      if (!isElement(next)) return [];
      for (const inner of elements(next)) if (/^[uo]l$/u.test(inner.tagName)) tree.detachNode(inner);
      const to = elements(next).find((element) => element.tagName === 'a')!;
      setAttr(to, 'href', `#${attr(heading, 'id')}`);
      dropAttr(to, 'aria-label', 'title');
      to.childNodes = [];
      tree.insertText(to, textOf(heading));
      // Nothing but a space keeps links apart that stand in a line.
      return entry === link ? [next, ...parseFragment(' ').childNodes] : [next];
    }));
  }
}
const anchorOf = (element: Element): string | null => {
  const href = attr(element, 'href');
  if (!href?.startsWith('#')) return null;
  try { return decodeURIComponent(href.slice(1)); } catch { return href.slice(1); }
};

/**
 * As light or dark as the words around them, so that they can be read on
 * whatever the site puts behind its code. Themes may lay out each thing in there as a line, so all of it is in one.
 */
const HUES = { key: 335, text: 155, value: 55, name: 265, type: 210, mark: 90, added: 155, removed: 30 };
const COLOURS = `pre [class^=ink-]{display:inline!important;margin:0;padding:0}pre .ink-code{display:block!important}${Object.entries(HUES).map(([kind, hue]) => `.ink-${kind}{color:oklch(from currentColor clamp(.5,l,.8) .09 ${hue})}`).join('')}.ink-quiet{opacity:.65}`;
const inside = (element: Element, name: string) => elements(element).filter(({ tagName }) => tagName === name);
const isCode = (pre: Element) => inside(pre, 'code').some((code) => /\blanguage-/u.test(attr(code, 'class') ?? ''));

/** Code as the site shows it: in the box that code of the last post is in, and bare where that is. */
function colour(coming: Child[], old: Child[]): boolean {
  const theirs = old.flatMap((node) => elements(node)).filter(({ tagName }) => tagName === 'pre');
  const drawn = theirs.find((pre) => inside(pre, 'span').length > 0);
  if (!drawn && theirs.some(isCode)) return false;
  let frame = drawn;
  for (let up = drawn?.parentNode; up && isElement(up) && (/^(?:figure|table|tbody|tr|td)$/u.test(up.tagName) || /highlight|code|chroma|shiki|hljs/iu.test(attr(up, 'class') ?? '')); up = up.parentNode) frame = up;
  const pattern = frame && serialize({ ...parseFragment(''), childNodes: [frame] } as Parent);

  // A card is finished before the site gets it.
  const cards = new Set<Node>(coming.flatMap((node) => elements(node)).filter((element) => /(?:^|\s)(?:kg|ink)-/u.test((attr(element, 'class') ?? '').replace('kg-card kg-code-card', ''))));
  let any = false;
  for (const pre of coming.flatMap((node) => elements(node, cards)).filter((element) => element.tagName === 'pre' && isCode(element))) {
    const code = inside(pre, 'code')[0]!;
    const words = rawText(code);
    const put = (into: Element, html: string) => { into.childNodes = []; fill(into, 0, parseFragment(html).childNodes); };
    const inner = `<span class="ink-code">${codeHtml(words, attr(code, 'class')!.match(/\blanguage-(\S+)/u)?.[1])}</span>`;
    any = true;
    const box = pattern === undefined ? null : parseFragment(pattern).childNodes[0]!;
    if (!box || !isElement(box)) { put(code, inner); continue; }
    const sheets = inside(box, 'pre');
    const innermost = (sheet: Element) => inside(sheet, 'code').at(-1) ?? sheet;
    put(innermost(sheets.at(-1)!), inner);
    const numbers = words.replace(/\n$/u, '').split('\n').map((_, index) => index + 1).join('\n');
    for (const sheet of sheets.slice(0, -1)) put(innermost(sheet), numbers);
    for (const caption of inside(box, 'figcaption')) tree.detachNode(caption);
    // In its place, and the same one: whoever holds on to it holds on to this.
    Object.assign(pre, { tagName: box.tagName, nodeName: box.nodeName, attrs: box.attrs });
    pre.childNodes = [];
    fill(pre, 0, box.childNodes);
  }
  return any;
}

/** `at`: where the page is from. `here`: where it is shown. Null when the post is not found in it. */
export function borrow(source: string, at: string, here: string, was: Said, now: Said, end = ''): string | null {
  const page = parse(source, { scriptingEnabled: false });
  const root = page.childNodes.find(isElement);
  const head = root?.childNodes.filter(isElement).find(({ tagName }) => tagName === 'head');
  const screen = root?.childNodes.filter(isElement).find(({ tagName }) => tagName === 'body');
  const place = screen && placeOf(screen, was);
  if (!head || !screen || !place) return null;

  // The text.
  const { box, from, to } = place;
  const old = box.childNodes.splice(from, to - from + 1);
  const ids = new Set(old.flatMap((node) => elements(node)).flatMap((element) => attr(element, 'id') ?? []));
  const coming = [...parseFragment(withFootnotes(now.html)).childNodes];
  fill(box, from, coming);
  const isColoured = colour(coming, old);
  const body = new Set<Node>(coming);
  const headings = coming.flatMap((node) => elements(node)).filter(({ tagName }) => /^h[23]$/u.test(tagName));
  headings.forEach((heading, index) => { if (!attr(heading, 'id')) setAttr(heading, 'id', `part-${index + 1}`); });
  relist(page, body, ids, headings);

  // What is said of it around the text.
  const texts = [...walk(page, body)].filter((node) => tree.isTextNode(node) && !(node.parentNode && isElement(node.parentNode) && SILENT.has(node.parentNode.tagName))) as Map5['textNode'][];
  const title = plain(was.title);
  const days = daysOf(was, was.lang);
  const newDays = daysOf(now, was.lang);
  for (const node of texts) {
    const said = plain(node.value);
    if (!said) continue;
    if (title && said === title) node.value = now.title;
    else if (was.description && said === plain(was.description)) node.value = now.description;
    else if (title.length > 3 && node.value.includes(was.title)) node.value = node.value.replace(was.title, () => now.title);
    else {
      // The longest, as a short one may be a part of it.
      const day = days.reduce((best, one, index) => (said.includes(one) && one.length > (days[best]?.length ?? 0) ? index : best), -1);
      if (day >= 0) node.value = plain(node.value).replace(days[day]!, () => newDays[day]!);
    }
  }

  for (const element of elements(page, body)) {
    const { tagName } = element;
    if (tagName === 'img' && was.shareImage && [attr(element, 'src'), attr(element, 'data-src')].includes(was.shareImage)) {
      dropAttr(element, 'srcset', 'data-src');
      if (now.shareImage) setAttr(element, 'src', now.shareImage); else tree.detachNode(element);
    }
    // Nothing of the page's runs here, so what stands in for scripts is what it shows. Words there only ask for them.
    if (tagName === 'noscript' && !elements(element).some((inner) => /^(?:link|style|img|picture)$/u.test(inner.tagName))) tree.detachNode(element);
    else if (tagName === 'noscript') {
      const parent = element.parentNode!;
      const index = parent.childNodes.indexOf(element);
      parent.childNodes.splice(index, 1);
      fill(parent, index, element.childNodes);
    }
    if (tagName === 'script' || tagName === 'iframe' || tagName === 'base' || (tagName === 'meta' && attr(element, 'http-equiv') !== undefined)) tree.detachNode(element);
    if (tagName === 'link') {
      if (!/stylesheet|icon/u.test(attr(element, 'rel') ?? '')) tree.detachNode(element);
      // Both ask for more than a page in a frame of its own may be given.
      dropAttr(element, 'integrity', 'crossorigin');
    }
  }
  // The address the rest is read from would take these along.
  for (const element of elements(page)) if (element.tagName === 'a' && attr(element, 'href')?.startsWith('#')) setAttr(element, 'href', here + attr(element, 'href')!);
  const base = tree.createElement('base', names.NS.HTML, [{ name: 'href', value: at }]);
  fill(head, 0, [base, ...(isColoured ? parseFragment(`<style>${COLOURS}</style>`).childNodes : [])]);
  fill(screen, 0, parseFragment(`<script ${AS_IT_IS}>${WEAR}</script>`).childNodes);
  fill(screen, screen.childNodes.length, parseFragment(end).childNodes);
  return serialize(page);
}
