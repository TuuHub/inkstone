// What every kind of export is read into before anything is written: posts that
// all look alike, whoever they came from.

import type { BlockFields } from '../../shared/blocks/define.ts';
import type { PictureBy } from '../../shared/model.ts';

export interface Incoming {
  /** The one it had, when that can go on being its id here. */
  id?: string;
  title: string;
  slug: string;
  /** The text, in one of the two. */
  html?: string;
  markdown?: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  canonical: string;
  featured: boolean;
  unlisted: boolean;
  tags: { name: string; slug: string }[];
  /** Names of those who wrote it, when it says. */
  authors?: string[];
  archived?: boolean;
  cover: { src: string; alt: string; caption: string; by: PictureBy | null };
  publishedAt: string | null;
  /** Readers have it already. */
  live: boolean;
  translates: { lang: string; slug: string } | null;
  lang?: string;
  /** Where its own file stood, for pictures named from there. */
  folder?: string;
  /** And what it was called, without the ending. */
  file?: string;
}

export interface Shelf {
  from: string;
  posts: Incoming[];
  /** What stands for the old site's address in it, when it leaves that open. */
  home: string | null;
  /** Pictures and the like that came along, by their path. */
  files: Map<string, Blob>;
  /** Blocks somebody made, when it came from here. */
  blocks?: BlockFields[];
}

export const BLANK: Incoming = {
  title: '', slug: '', excerpt: '', seoTitle: '', seoDescription: '', canonical: '', featured: false, unlisted: false, tags: [],
  cover: { src: '', alt: '', caption: '', by: null }, publishedAt: null, live: false, translates: null,
};

export const dateOf = (text: string | null | undefined): string | null => {
  const at = Date.parse(text ?? '');
  return Number.isNaN(at) || at <= 0 ? null : new Date(at).toISOString();
};
