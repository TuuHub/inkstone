// What every kind of export is read into before anything is written: posts that
// all look alike, whoever they came from.

import type { BlockFields } from '#core/shared/blocks/define.ts';
import type { Author, Fact, KeptAs, PictureBy, Stage } from '#core/shared/model.ts';
import type { PageSetup } from '#core/shared/sheet.ts';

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
  /** No post but a page, such as an About. */
  page?: boolean;
  /** Whatever else it said of itself, for the fields a site has of its own. */
  more?: Record<string, unknown>;
  tags: { name: string; slug: string }[];
  /** Names of those who wrote it, when it says. */
  authors?: string[];
  /** Only some could read it, or read all of it. It waits as a draft, so that nothing gets out. */
  closed?: boolean;
  /** Where readers found it, for links to it in other texts. */
  address?: string;
  archived?: boolean;
  /** How it lies on paper, how its headings count, what it says of itself under its title, and what it began as. */
  sheet?: PageSetup;
  numbering?: string;
  facts?: Fact[];
  template?: string;
  /** How far along a draft was, and whether it was put off. */
  stage?: Stage;
  deferred?: string;
  /** No post, but kept here to be used again. */
  keptAs?: KeptAs;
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
  /** What is known of those who wrote. */
  people?: Pick<Author, 'name' | 'url' | 'avatar' | 'bio'>[];
  /** The beginnings of the addresses its own files are at, which go when the old site does. */
  keeps?: string[];
  /** What was in it that has no place here. */
  left?: { /** Without a word on them: the old site filled them in. */ pages: number; comments: number };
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
