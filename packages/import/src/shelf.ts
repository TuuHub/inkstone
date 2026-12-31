// What every kind of export is read into: posts that all look alike, whoever
// they came from.

export interface PictureBy { name: string; url: string }
/** One of those who wrote. What is not known is empty. */
export interface Person { name: string; url: string; avatar: string; bio: string }

export interface Incoming {
  /** The one it had. */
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
  /** Whatever it said of itself, in its own words: all that stood on top of a file, or WordPress's custom fields. */
  more?: Record<string, unknown>;
  /** `image`: the picture it had there. */
  tags: { name: string; slug: string; image?: string }[];
  /** Names of those who wrote it, when it says. */
  authors?: string[];
  /** Only some could read it, or read all of it, in a way that there is nothing for here. */
  closed?: boolean;
  /** Who reads on below the paywall in its text. */
  paywall?: 'paid' | 'members';
  /** Where readers found it, for links to it in other texts. */
  address?: string;
  /** Where relative links and pictures in the text are read from. */
  base?: string;
  archived?: boolean;
  cover: { src: string; alt: string; caption: string; by: PictureBy | null };
  publishedAt: string | null;
  /** Readers have it already. */
  live: boolean;
  /** It is another post in another language. */
  translates: { lang: string; slug: string } | null;
  lang?: string;
  /** Where its own file stood, for pictures named from there. */
  folder?: string;
  /** And what it was called, without the ending. */
  file?: string;
}

export interface Shelf {
  /** Whose posts these are: `Ghost`, `WordPress`, `RSS`, `Markdown`, `HTML`. */
  from: string[];
  posts: Incoming[];
  /** What stands for the old site's address in it, when it leaves that open. */
  home: string | null;
  /** Pictures and the like that came along, by their path. */
  files: Map<string, Blob>;
  /** What is known of those who wrote. */
  people?: Person[];
  /** The beginnings of the addresses its own files are at, which go when the old site does. */
  keeps?: string[];
  /** What was in it and is not read. */
  left?: { /** Without a word on them: the old site filled them in. */ pages: number; comments: number };
}

export const BLANK: Incoming = {
  title: '', slug: '', excerpt: '', seoTitle: '', seoDescription: '', canonical: '', featured: false, unlisted: false, tags: [],
  cover: { src: '', alt: '', caption: '', by: null }, publishedAt: null, live: false, translates: null,
};

export const dateOf = (text: string | null | undefined): string | null => {
  const at = Date.parse(text ?? '');
  return Number.isNaN(at) || at <= 0 ? null : new Date(at).toISOString();
};
