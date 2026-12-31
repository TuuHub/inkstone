// Markup from elsewhere, brought to one set of shapes, which are those of
// Ghost's cards. Ghost, WordPress and hand-written pages each have a way to
// write a gallery or a film; after this there is one.

import { settleCode, TEXT } from './code.ts';
import { embedOf } from './embeds.ts';
import { isPaywallSign } from '../../text/src/paywall-sign.ts';
import { nameAt, titleFrom } from './names.ts';

// The page may be of a parser that was only lent, so its kinds are known by their numbers.
const [ELEMENT, COMMENT] = [1, 8];

/** What a site writes in place of an address, or null. */
export type Mark = (address: string) => string | null;
const NO_MARK: Mark = () => null;

/** Tags whose point is in the tag, not in the words between. */
const RAW = 'script, style, form, svg, canvas, object, embed, applet, button, input, select, textarea, math, link[rel="stylesheet"]';
/** Scripts that only draw what has a shape of its own. */
const HELPERS = 'script[src*="platform.twitter.com"], script[src*="instagram.com/embed"], script[src*="player.vimeo.com"], script[src*="embed.js"], script[src*="iframeResizer"], noscript, template';

type Child = globalThis.Node | string;
function make(page: Document, tag: string, attributes: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const element = page.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}
const words = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/gu, ' ').trim() ?? '';
const widthOf = (element: Element) => (element.closest('.alignfull, .kg-width-full') ? 'kg-width-full' : element.closest('.alignwide, .kg-width-wide') ? 'kg-width-wide' : 'kg-width-regular');
const unwrap = (element: Element) => element.replaceWith(...element.childNodes);

/** The full picture behind a small one that links to it, and the picture itself. */
const PICTURE = /\.(?:jpe?g|png|gif|webp|avif)(?:\?\S*)?$/iu;

/** Pictures that wait to be scrolled to keep their address elsewhere. */
export function waitsAt(image: Element): string | null {
  const address = image.getAttribute('data-src') || image.getAttribute('data-lazy-src') || image.getAttribute('data-orig-file');
  if (!address) return null;
  const url = URL.parse(address, 'https://site.example/');
  return url && (url.protocol === 'https:' || url.protocol === 'http:') ? address : null;
}

function settleImage(image: HTMLImageElement): void {
  const lazy = waitsAt(image);
  if (lazy && (!image.getAttribute('src') || /^data:/u.test(image.getAttribute('src')!))) image.setAttribute('src', lazy);
  const link = image.closest('a');
  if (link && PICTURE.test(link.getAttribute('href') ?? '') && link.querySelectorAll('img').length === 1 && !words(link)) {
    // A small picture that opens the large one: the large one is the picture.
    if (/-\d+x\d+\.\w+$/u.test(image.getAttribute('src') ?? '')) {
      image.setAttribute('src', link.getAttribute('href')!);
      image.removeAttribute('width');
      image.removeAttribute('height');
    }
    unwrap(link);
  }
}

/** `<figcaption><p><span>…`: a caption is one line of text. */
function settleCaption(caption: Element, page: Document): void {
  const lines = [...caption.querySelectorAll('p, div')];
  lines.forEach((line, index) => {
    if (index) line.before(page.createElement('br'));
    unwrap(line);
  });
  if (!words(caption) && !caption.querySelector('img')) caption.remove();
}

/** What stands in a figure that is neither its pictures nor its caption, nor in a figure of its own. */
const beside = (box: Element, caption: Element | null): Node[] => [...box.childNodes].flatMap((node) => {
  if (node === caption || /^(?:IMG|FIGURE)$/u.test(node.nodeName)) return [];
  if (node.nodeType === ELEMENT && (node as Element).querySelector('img, figcaption, figure')) return beside(node as Element, caption);
  return node.textContent?.trim() ? [node] : [];
});

function gallery(page: Document, images: HTMLImageElement[], caption: Element | null, width: string): HTMLElement {
  const row = make(page, 'div', { class: 'kg-gallery-row' });
  const said = images.map((image) => words(image.closest('figure, li, dl, .gallery-item')?.querySelector('figcaption, .gallery-caption, .blocks-gallery-item__caption')));
  images.forEach((image, index) => {
    row.append(make(page, 'div', { class: 'kg-gallery-image' }, image, ...(said[index] ? [make(page, 'p', { class: 'kg-gallery-caption' }, said[index])] : [])));
  });
  const box = make(page, 'figure', { class: `kg-card kg-gallery-card ${width}` }, row);
  if (caption) box.append(make(page, 'figcaption', {}, ...caption.childNodes));
  return box;
}

const bookmark = (page: Document, { url, title = '', description = '', image = '', site = '' }: { url: string; title?: string; description?: string; image?: string; site?: string }, caption?: Element | null) =>
  make(page, 'figure', { class: 'kg-card kg-bookmark-card' }, make(page, 'a', { class: 'kg-bookmark-container', href: url },
    make(page, 'div', { class: 'kg-bookmark-title' }, title), make(page, 'div', { class: 'kg-bookmark-description' }, description), make(page, 'span', { class: 'kg-bookmark-author' }, site),
    ...(image ? [make(page, 'div', { class: 'kg-bookmark-thumbnail' }, make(page, 'img', { src: image }))] : [])), ...(caption ? [caption] : []));

const paper = (page: Document, { url, title, name = '', size = '' }: { url: string; title: string; name?: string; size?: string }) =>
  make(page, 'div', { class: 'kg-card kg-file-card' }, make(page, 'a', { href: url, download: name || nameAt(url) },
    make(page, 'div', { class: 'kg-file-card-title' }, title || titleFrom(name || nameAt(url))), make(page, 'span', { class: 'kg-file-card-filesize' }, size)));

const button = (page: Document, link: Element, center: boolean) =>
  make(page, 'div', { class: `kg-card kg-button-card kg-align-${center ? 'center' : 'left'}` }, make(page, 'a', { href: link.getAttribute('href') ?? '' }, words(link)));

/** An address on a line of its own, as something to look at. */
export function shownAddress(page: Document, address: string, own: Mark, caption?: Element | null): HTMLElement {
  const mark = own(address);
  if (mark) return make(page, 'p', {}, mark);
  const embed = embedOf(address);
  return embed
    ? make(page, 'figure', { class: 'kg-card kg-embed-card' }, make(page, 'iframe', { src: embed.src, ...(embed.w ? { width: String(embed.w) } : {}), ...(embed.h ? { height: String(embed.h) } : {}) }), ...(caption ? [caption] : []))
    : bookmark(page, { url: address }, caption);
}

/** Cards of several parts, as the parts. */
function takeApart(root: ParentNode, page: Document): void {
  for (const card of root.querySelectorAll<HTMLElement>('.kg-header-card, .kg-signup-card, .kg-product-card, .kg-cta-card, .wp-block-cover, .wp-block-media-text')) {
    const parts: HTMLElement[] = [];
    const background = card.getAttribute('data-background-image') || card.style.backgroundImage.match(/url\(["']?([^"')]+)/u)?.[1];
    if (background) parts.push(make(page, 'img', { src: background }));
    if (card.matches('.wp-block-cover, .wp-block-media-text')) {
      card.before(...parts);
      unwrap(card);
      continue;
    }
    const heading = card.querySelector('h1, h2, h3, h4, .kg-product-card-title');
    for (const image of card.querySelectorAll('img')) parts.push(make(page, 'img', { src: image.getAttribute('src') ?? '', alt: image.getAttribute('alt') === 'CTA Image' ? '' : image.getAttribute('alt') ?? '', ...(image.getAttribute('width') ? { width: image.getAttribute('width')!, height: image.getAttribute('height') ?? '' } : {}) }));
    if (words(heading)) parts.push(make(page, heading!.matches('h1, h2') ? 'h2' : 'h3', {}, ...heading!.childNodes));
    for (const line of card.querySelectorAll('p, .kg-product-card-description, .kg-header-card-subheader, .kg-cta-sponsor-label')) {
      if (line.closest('form') || line.querySelector('p') || !words(line)) continue;
      parts.push(make(page, 'p', {}, ...line.childNodes));
    }
    const stars = card.querySelectorAll('.kg-product-card-rating-active').length;
    if (stars) parts.push(make(page, 'p', {}, '★'.repeat(stars) + '☆'.repeat(Math.max(0, 5 - stars))));
    for (const link of card.querySelectorAll('a[href]')) if (words(link) && (link.matches('[class*="button"], [class*="btn"]'))) parts.push(button(page, link, true));
    card.replaceWith(...parts);
  }
}

function wordpress(root: ParentNode, page: Document, own: Mark): void {
  for (const line of root.querySelectorAll('.wp-block-spacer, .screen-reader-text, .sharedaddy, .jp-relatedposts')) line.remove();
  // Outer first: a gallery holds figures of its own.
  for (const box of root.querySelectorAll<HTMLElement>('.wp-block-gallery, .blocks-gallery-grid, .gallery, .tiled-gallery')) {
    if (!box.isConnected || box.closest('.kg-gallery-card')) continue;
    const images = [...box.querySelectorAll('img')];
    const caption = box.querySelector(':scope > figcaption, :scope > .blocks-gallery-caption');
    if (!images.length) continue;
    const outer = box.parentElement?.matches('figure') && box.parentElement.querySelectorAll('img').length === images.length ? box.parentElement : box;
    outer.replaceWith(gallery(page, images, caption ?? outer.querySelector(':scope > figcaption'), widthOf(box) === 'kg-width-full' ? 'kg-width-full' : 'kg-width-wide'));
  }
  for (const box of root.querySelectorAll('.wp-block-embed, .wp-block-embed__wrapper')) {
    if (!box.isConnected) continue;
    const address = words(box.querySelector('.wp-block-embed__wrapper') ?? box);
    if (box.querySelector('iframe') || !/^https?:\/\/\S+$/u.test(address)) continue;
    box.replaceWith(shownAddress(page, address, own, box.querySelector('figcaption')));
  }
  for (const box of root.querySelectorAll('.wp-block-file')) {
    const link = box.querySelector('a[href]');
    if (link) box.replaceWith(paper(page, { url: link.getAttribute('href')!, title: words(link) }));
  }
  for (const box of root.querySelectorAll<HTMLElement>('.wp-block-buttons, .wp-block-button')) {
    if (!box.isConnected) continue;
    const center = Boolean(box.closest('.is-content-justification-center, .aligncenter')) || box.matches('.is-content-justification-center, .aligncenter');
    const links = [...box.querySelectorAll('a')].filter((link) => words(link));
    if (links.length) box.replaceWith(...links.map((link) => button(page, link, center)));
  }
  for (const fold of root.querySelectorAll('.wp-block-accordion-item')) {
    const title = words(fold.querySelector('.wp-block-accordion-heading__toggle-title') ?? fold.querySelector('.wp-block-accordion-heading'));
    fold.replaceWith(make(page, 'details', {}, make(page, 'summary', {}, title), ...fold.querySelector('.wp-block-accordion-panel')?.childNodes ?? []));
  }
  // One under the other, each under its name.
  for (const box of root.querySelectorAll('.wp-block-tabs')) {
    const names = [...box.querySelectorAll('.wp-block-tab-list button')].map(words);
    [...box.querySelectorAll('.wp-block-tab-panel')].forEach((part, index) => { if (names[index]) part.prepend(make(page, 'h3', {}, names[index])); });
    box.querySelectorAll('.wp-block-tab-list').forEach((list) => list.remove());
  }
  for (const verse of root.querySelectorAll('pre.wp-block-verse')) {
    const line = make(page, 'p', {});
    verse.querySelectorAll('br').forEach((end) => end.replaceWith('\n'));
    verse.textContent.split('\n').forEach((part, index) => { if (index) line.append(page.createElement('br')); line.append(part); });
    verse.replaceWith(line);
  }
  // WordPress says how wide a block is on a box around it.
  for (const figure of root.querySelectorAll('figure')) {
    if (!/kg-width/u.test(figure.className)) figure.classList.add(widthOf(figure));
  }
}

/** Social posts come as a quote and a script that draws them. The quote is enough. */
function quotes(root: ParentNode, page: Document): void {
  for (const quote of root.querySelectorAll('blockquote.twitter-tweet, blockquote.twitter-video, blockquote.instagram-media, blockquote.tiktok-embed')) {
    const links = [...quote.querySelectorAll('a[href]')];
    const link = quote.getAttribute('data-instgrm-permalink') || quote.getAttribute('cite') || links.at(-1)?.getAttribute('href');
    const said = [...quote.querySelectorAll('p')].filter((line) => words(line)).map((line) => make(page, 'p', {}, ...line.childNodes));
    if (!link) continue;
    const by = quote.textContent.match(/—\s*([^\n]+?)\s*(?:\(@\w+\))/u)?.[1];
    if (!said.length || quote.matches('.instagram-media')) (quote.closest('figure') ?? quote).replaceWith(bookmark(page, { url: link }));
    else (quote.closest('figure') ?? quote).replaceWith(make(page, 'blockquote', {}, ...said, make(page, 'p', {}, '— ', make(page, 'a', { href: link }, by || URL.parse(link)?.hostname || link))));
  }
  for (const cite of root.querySelectorAll('blockquote > cite, blockquote > footer')) cite.replaceWith(make(page, 'p', {}, '— ', ...cite.childNodes));
}

/**
 * A picture in a line of text becomes one between two lines. A line in
 * italics right under it was its caption.
 */
function liftImages(root: ParentNode, page: Document): void {
  const isGap = (node: ChildNode | undefined) => node?.nodeName === 'BR' || (node?.nodeType === TEXT && !node.textContent!.trim());
  const isPicture = (node: ChildNode) => node.nodeName === 'IMG' || (node.nodeType === ELEMENT && node.nodeName !== 'FIGURE' && !words(node as Element) && (node as Element).querySelectorAll('img').length === 1);
  for (const line of root.querySelectorAll('p, h1, h2, h3, h4, h5, h6')) {
    if (!line.querySelector('img') || line.closest('figure, .kg-card')) continue;
    const nodes = [...line.childNodes];
    const parts: Element[] = [];
    let piece: ChildNode[] = [];
    const end = () => {
      while (isGap(piece[0])) piece.shift();
      while (isGap(piece.at(-1))) piece.pop();
      if (piece.length) { const next = line.cloneNode() as Element; next.append(...piece); parts.push(next); }
      piece = [];
    };
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index]!;
      if (!isPicture(node)) { piece.push(node); continue; }
      end();
      const image = node.nodeName === 'IMG' ? node as Element : (node as Element).querySelector('img')!;
      // A link around the whole line stays where it is: it cannot go into what stands in it.
      const link = line.contains(image.closest('a')) ? image.closest('a') : null;
      const figure = make(page, 'figure', { class: `kg-card kg-image-card ${widthOf(image)}` }, link ?? image);
      let next = index + 1;
      while (isGap(nodes[next])) next += 1;
      const under = nodes[next];
      if (next > index + 1 && under && /^(?:EM|I|SMALL)$/u.test(under.nodeName) && (!nodes[next + 1] || isGap(nodes[next + 1]))) {
        figure.append(make(page, 'figcaption', {}, ...under.childNodes));
        index = next;
      }
      parts.push(figure);
    }
    end();
    line.replaceWith(...parts);
  }
}

/** A list with boxes to tick, however it says so. */
function tasks(root: ParentNode): void {
  for (const box of root.querySelectorAll<HTMLInputElement>('li input[type="checkbox"]')) {
    const item = box.closest('li')!;
    const list = item.parentElement;
    // Only the box a line begins with.
    if (!list?.matches('ul') || item.querySelector('input') !== box) continue;
    list.setAttribute('data-type', 'taskList');
    if (!item.hasAttribute('data-checked')) item.setAttribute('data-checked', String(box.hasAttribute('checked')));
    const label = box.closest('label');
    box.remove();
    if (label && item.contains(label)) unwrap(label);
  }
  // One kind of list: a line without a box among them gets one.
  for (const list of root.querySelectorAll('[data-type="taskList"]')) for (const item of list.children) if (item.matches('li')) item.setAttribute('data-type', 'taskItem');
}

export interface BringOptions {
  /** An address that is something of the site's own becomes this line instead of a frame or a card. */
  mark?: Mark;
  /** Marks what has no shape of its own, such as a form or a script, as `<div data-raw-html="…">`. Leave it off for the clipboard, which carries a page's own scraps. */
  keep?: boolean;
}

const SMALL: [string, string] = ['0123456789+-=()n', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ'];
const LOW: [string, string] = ['0123456789+-=()', '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎'];
/** x² and H₂O mean something else on the line. */
function raise(root: ParentNode): void {
  for (const element of root.querySelectorAll('sup, sub')) {
    const [from, to] = element.nodeName === 'SUP' ? SMALL : LOW;
    const signs = [...element.textContent.trim()].map((sign) => [...to][from.indexOf(sign)]);
    if (!element.childElementCount && signs.length && signs.every(Boolean)) element.replaceWith(signs.join(''));
  }
}

/** Works on `root` in place. */
export function bring(root: HTMLElement, { mark: own = NO_MARK, keep = false }: BringOptions = {}): void {
  const page = root.ownerDocument;
  root.querySelectorAll(HELPERS).forEach((element) => element.remove());
  raise(root);

  // Ghost marks where hand-written markup begins and ends.
  const walk = page.createTreeWalker(root, 128);
  const comments: Comment[] = [];
  while (walk.nextNode()) comments.push(walk.currentNode as Comment);
  for (const begin of comments) {
    if (!/^\s*kg-card-begin: html\s*$/u.test(begin.data)) continue;
    const parts: ChildNode[] = [];
    for (let node = begin.nextSibling; node && !(node.nodeType === COMMENT && /kg-card-end: html/u.test((node as Comment).data)); node = node.nextSibling) parts.push(node);
    const isRaw = parts.some((part) => part.nodeType === ELEMENT && ((part as Element).matches(RAW) || (part as Element).querySelector(RAW)));
    if (!keep || !isRaw) continue;
    const box = make(page, 'div');
    begin.before(box);
    box.append(...parts);
    box.replaceWith(make(page, 'div', { 'data-raw-html': box.innerHTML.trim() }));
  }
  for (const comment of comments) if (isPaywallSign(`<!--${comment.data}-->`)) comment.replaceWith(make(page, 'div', { 'data-paywall': '' })); else comment.remove();
  settleCode(root, page);

  root.querySelectorAll('figcaption').forEach((caption) => settleCaption(caption, page));
  root.querySelectorAll('img').forEach(settleImage);
  takeApart(root, page);
  wordpress(root, page, own);
  quotes(root, page);
  liftImages(root, page);
  tasks(root);

  for (const card of root.querySelectorAll('.kg-file-card')) {
    const link = card.querySelector('a[href]');
    const caption = card.querySelector('.kg-file-card-caption');
    if (!link) continue;
    // A title is all a file says. What else was said of it stands under it.
    if (words(caption)) card.after(make(page, 'p', {}, words(caption)));
    card.replaceWith(paper(page, { url: link.getAttribute('href')!, title: words(card.querySelector('.kg-file-card-title')), name: link.getAttribute('download') || words(card.querySelector('.kg-file-card-filename')), size: words(card.querySelector('.kg-file-card-filesize')) }));
  }
  for (const card of root.querySelectorAll('.kg-nft-card')) {
    const link = card.querySelector('a[href]');
    if (link) card.replaceWith(bookmark(page, { url: link.getAttribute('href')!, title: words(card.querySelector('.kg-nft-title')), description: words(card.querySelector('.kg-nft-description')), image: card.querySelector('img')?.getAttribute('src') ?? '' }));
  }
  for (const frame of root.querySelectorAll('iframe')) {
    const mark = own(frame.getAttribute('src') ?? '');
    if (mark) (frame.closest('figure') ?? frame).replaceWith(make(page, 'p', {}, mark));
  }

  // Words beside a picture are what is said of it, or stand under it where something is said already.
  for (const figure of [...root.querySelectorAll('figure:not(.kg-card:not(.kg-image-card))')].reverse()) {
    if (figure.querySelector('table, pre, blockquote, video, audio, iframe')) continue;
    // One around nothing, or around a picture that has its own, says nothing.
    const pictures = figure.querySelectorAll('img').length;
    if (!pictures || (pictures === 1 && figure.querySelector('figure'))) { unwrap(figure); continue; }
    const caption = figure.querySelector(':scope > figcaption') ?? figure.querySelector('figcaption');
    const said = beside(figure, caption).flatMap((node) => (node.nodeName === 'FIGCAPTION' ? [...node.childNodes] : [node]));
    if (!said.length) continue;
    const line = make(page, caption ? 'p' : 'figcaption', {}, ...said);
    if (caption) figure.after(line); else { figure.append(line); settleCaption(line, page); }
  }
  // A figure is a box around one thing. Around anything but a picture, a film or a frame it says nothing.
  for (const figure of root.querySelectorAll('figure')) {
    const held = figure.querySelector('table, pre, blockquote');
    const caption = figure.querySelector(':scope > figcaption');
    const pictures = [...figure.querySelectorAll('img')];
    if (held && !figure.querySelector('video, audio, iframe')) {
      // A block of code has a place for the name of its file.
      if (figure.matches('.kg-code-card') && caption && words(caption).length <= 100 && !caption.querySelector('a')) continue;
      if (held.matches('table') && figure.querySelectorAll('table').length === 1 && caption && !caption.contains(held) && words(caption).length <= 300 && !caption.querySelector('a') && !held.querySelector('caption')) {
        held.prepend(make(page, 'caption', {}, words(caption)));
        caption.remove();
      } else if (caption) caption.replaceWith(make(page, 'p', {}, ...caption.childNodes));
      unwrap(figure);
    } else if (pictures.length > 1 && !figure.matches('.kg-gallery-card, .kg-bookmark-card') && !figure.querySelector('video, audio, iframe')) {
      figure.replaceWith(gallery(page, pictures, caption, widthOf(figure)));
    }
  }
  // A caption of nothing is a line of text.
  for (const caption of root.querySelectorAll('figcaption')) if (!caption.closest('figure')) caption.replaceWith(make(page, 'p', {}, ...caption.childNodes));

  if (!keep) return;
  for (const element of root.querySelectorAll(RAW)) {
    if (!element.isConnected || element.parentElement?.closest(RAW) || element.closest('[data-raw-html], .kg-card, figure')) continue;
    element.replaceWith(make(page, 'div', { 'data-raw-html': element.outerHTML }));
  }
}

/** A title there is no level for keeps its place in the outline. */
export function settleHeadings(root: ParentNode, page: Document): void {
  for (const heading of root.querySelectorAll('h1, h5, h6')) {
    const next = page.createElement(heading.tagName === 'H1' ? 'h2' : 'h4');
    next.append(...heading.childNodes);
    heading.replaceWith(next);
  }
}
