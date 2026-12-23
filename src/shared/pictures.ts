// Pictures and the places they come from.

import type { JSONContent } from '@tiptap/core';

import { creditOf } from './caption.ts';
import type { Part } from './crop.ts';
import type { Photo } from './outside.ts';

const UNSPLASH = 'images.unsplash.com';
export const UNSPLASH_HOME = 'https://unsplash.com/?utm_source=inkstone&utm_medium=referral';

/** The same picture at about this width, where its host makes one on request. */
export function atWidth(src: string, width: number): string {
  const url = URL.parse(src);
  if (url?.hostname !== UNSPLASH) return src;
  // What else the address says stays: Unsplash counts a photo's views by it.
  for (const name of ['h', 'fm', 'crop', 'cs']) url.searchParams.delete(name);
  for (const [name, value] of Object.entries({ auto: 'format', fit: 'max', q: '75', w: String(width) })) url.searchParams.set(name, value);
  return url.href;
}

/** Unsplash wants its pictures shown from its own address, and cuts them there. In pixels of the whole picture; null for all of it. */
export function cutThere(src: string, part: Part | null): string | null {
  const url = URL.parse(src);
  if (url?.hostname !== UNSPLASH) return null;
  if (part) url.searchParams.set('rect', [part.x, part.y, part.w, part.h].join(','));
  else url.searchParams.delete('rect');
  // A comma is itself in an address, and easier to read.
  return url.href.replaceAll('%2C', ',');
}
/** Which part an address of theirs shows, in the same pixels. */
export function cutOf(src: string): Part | null {
  const [x, y, w, h, more] = (URL.parse(src)?.searchParams.get('rect') ?? '').split(',').map(Number);
  return more === undefined && w! > 0 && h! > 0 && x! >= 0 && y! >= 0 ? { x: x!, y: y!, w: w!, h: h! } : null;
}
/** Where its measures are to be had. */
export const measuresAt = (src: string): string => { const url = new URL(cutThere(src, null)!); for (const name of ['w', 'h', 'fit', 'crop']) url.searchParams.delete(name); url.searchParams.set('fm', 'json'); return url.href; };
/** From what is said there: turned upright, as it is shown. */
export function measuresIn(said: { PixelWidth?: number; PixelHeight?: number; Orientation?: number }): { w: number; h: number } | null {
  const { PixelWidth: w, PixelHeight: h, Orientation: turned = 1 } = said;
  return w && h ? (turned > 4 ? { w: h, h: w } : { w, h }) : null;
}

export const isUnsplash = (address: string) => /^https:\/\/(?:[\w-]+\.)?unsplash\.com\//u.test(address);

/** The line under a picture that says whose it is, as Unsplash asks for it. */
export function creditLine({ by }: Pick<Photo, 'by'>, lang: string): JSONContent[] {
  return creditOf(by, lang).map(({ text, href }) => ({ type: 'text', text, ...(href ? { marks: [{ type: 'link', attrs: { href } }] } : {}) }));
}

/** A picture from there, as a block of a text. */
export const photoBlock = (photo: Photo, lang: string): JSONContent => ({
  type: 'figure', attrs: { src: photo.src, alt: photo.alt, width: 'regular', w: photo.w, h: photo.h }, content: creditLine(photo, lang),
});
