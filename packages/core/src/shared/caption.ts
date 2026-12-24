// The line under a cover: what somebody wrote, and whose picture it is. People
// see and change it as one line. It is kept as two fields, so that a site can put
// the name where it likes. What is written may hold links, as `[words](address)`.

import type { PictureBy } from './model.ts';
import { isUnsplash, UNSPLASH_HOME } from './pictures.ts';

export interface Piece { text: string; href?: string }
export interface Written { caption: string; by: PictureBy | null }

const LINK = /\[((?:\\[\\[\]]|[^\\[\]])+)\]\((https?:\/\/[^\s()]+)\)/giu;
const plainly = (text: string) => text.replace(/\\([\\[\]])/gu, '$1');
const marked = (text: string) => text.replace(/[\\[\]]/gu, '\\$&');
const BETWEEN = ' · ';

/** Pieces with the same address, or none, are one. */
const joined = (pieces: Piece[]): Piece[] => pieces.reduce<Piece[]>((all, { text, href }) => {
  const last = all.at(-1);
  if (last && last.href === href) last.text += text;
  else if (text) all.push(href ? { text, href } : { text });
  return all;
}, []);

export function piecesOf(caption: string): Piece[] {
  const pieces: Piece[] = [];
  let at = 0;
  for (const { 0: whole, 1: text, 2: href, index } of caption.matchAll(LINK)) {
    pieces.push({ text: plainly(caption.slice(at, index)) }, { text: plainly(text!), href });
    at = index + whole.length;
  }
  return joined([...pieces.filter(({ text }) => text), { text: plainly(caption.slice(at)) }]);
}

/** Only what could be taken for a link is marked, so that most of it stays as it was typed. */
export function captionOf(pieces: Piece[]): string {
  const links = pieces.some(({ href }) => href);
  const whole = pieces.map(({ text, href }) => (href ? `[${marked(text)}](${href.replace(/[\s()]/gu, encodeURIComponent).replaceAll('(', '%28').replaceAll(')', '%29')})` : links ? marked(text) : text)).join('');
  return links || plainOf(piecesOf(whole)) === whole ? whole : marked(whole);
}
export const plainOf = (pieces: Piece[]): string => pieces.map(({ text }) => text).join('');

/** Whose picture it is, in the words Unsplash asks for where it is from there. */
export function creditOf({ name, url }: PictureBy, lang: string): Piece[] {
  const who = /^https?:/iu.test(url) ? { text: name, href: url } : { text: name };
  return isUnsplash(url) ? [{ text: lang.startsWith('zh') ? '摄影：' : lang.startsWith('ja') ? '撮影：' : 'Photo by ' }, who, { text: ' / ' }, { text: 'Unsplash', href: UNSPLASH_HOME }] : [who];
}

export function lineOf({ caption, by }: Written, lang: string): Piece[] {
  const written = piecesOf(caption);
  return joined([...written, ...(by?.name ? [...(written.length ? [{ text: BETWEEN }] : []), ...creditOf(by, lang)] : [])].map((piece) => ({ ...piece })));
}

/** Back into two, where the end of it still says whose picture it is. Else all of it is what somebody wrote. */
export function readLine(line: Piece[], lang: string): Written {
  const whole = { caption: captionOf(line), by: null };
  for (const at of [line.length - 3, line.length - 1]) {
    const { text: name, href: url } = line[at] ?? { text: '' };
    if (!url || name !== name.trim() || (at === line.length - 1 && isUnsplash(url))) continue;
    const by = { name, url };
    const before = line.slice(0, at).map((piece) => ({ ...piece }));
    // The words before the name belong to it, and so does what is between.
    const lead = creditOf(by, lang)[0]!;
    const last = before.at(-1);
    if (last && !last.href) {
      if (!lead.href && last.text.endsWith(lead.text)) last.text = last.text.slice(0, -lead.text.length);
      if (last.text.endsWith(BETWEEN)) last.text = last.text.slice(0, -BETWEEN.length);
    }
    const parted = { caption: captionOf(joined(before)), by };
    // Only if it comes out as it was typed, or the line would change under the hand.
    if (JSON.stringify(lineOf(parted, lang)) === JSON.stringify(line)) return parted;
  }
  return whole;
}

const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
export const htmlOf = (pieces: Piece[]): string => pieces.map(({ text, href }) => (href ? `<a href="${escape(href)}">${escape(text)}</a>` : escape(text))).join('');
/** For a post that went out: what is under its cover, as HTML. */
export const underCover = ({ shareImageCaption: plain, shareImageCaptionHtml: html, shareImageBy: by }: { shareImageCaption: string; shareImageCaptionHtml?: string; shareImageBy: PictureBy | null }, lang: string): string =>
  [html ?? escape(plain ?? ''), by?.name ? htmlOf(creditOf(by, lang)) : ''].filter(Boolean).join(BETWEEN);
