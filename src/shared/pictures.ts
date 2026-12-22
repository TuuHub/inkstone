// Pictures and the places they come from.

import type { JSONContent } from '@tiptap/core';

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

export const isUnsplash = (address: string) => /^https:\/\/(?:[\w-]+\.)?unsplash\.com\//u.test(address);

/** The line under a picture that says whose it is, as Unsplash asks for it. */
export function creditLine({ by }: Pick<Photo, 'by'>, lang: string): JSONContent[] {
  const link = (text: string, href: string): JSONContent => ({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] });
  return [{ type: 'text', text: lang.startsWith('zh') ? '摄影：' : 'Photo by ' }, link(by.name, by.url), { type: 'text', text: ' / ' }, link('Unsplash', UNSPLASH_HOME)];
}

/** A picture from there, as a block of a text. */
export const photoBlock = (photo: Photo, lang: string): JSONContent => ({
  type: 'figure', attrs: { src: photo.src, alt: photo.alt, width: 'regular', w: photo.w, h: photo.h }, content: creditLine(photo, lang),
});
