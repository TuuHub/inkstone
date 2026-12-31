// The records every browser keeps a copy of. A post's text is not among them:
// each language of it is a Yjs document of its own, named by bodyId().
//
// Fields are flat, so that a field is as small as what one person changes at a
// time; see merge.ts for two that change the same one. What differs by language
// is a field per language: `title` in the post's own, `title:en` in English.

import { slugify } from '../../../import/src/names.ts';
import { CARD_SERVICE, readCard } from './card.ts';
import { BLOCK_CHECKS, FIELD_KEY, NEW_BLOCK, type BlockField, type BlockFields } from './blocks/define.ts';
import { placesOf, type Says } from './says.ts';
import { isSetup, type PageSetup } from '../../../typst/src/setup.ts';
import { isNumbering, type Numbering } from '../../../text/src/numbering.ts';

/** Something a text says of itself under its title, such as a course or a student number. */
export interface Fact { name: string; value: string }

export interface Credit {
  /** `provider/model`. */
  ai: string;
  /** What it helped with, in the writer's words. */
  note: string;
}

/** Whose picture it is, and where they are found. */
export interface PictureBy { name: string; url: string }

/** Who a text is by. Not an account, though it can be somebody who has one. */
export interface Author {
  id: string;
  name: string;
  /** Their own page. */
  url: string;
  /** What they look like: see face/address.ts. Empty until somebody chose. */
  avatar: string;
  bio: string;
  /** Who it is among those who sign in. They have that person's face then. */
  person?: string;
}

export interface Live {
  release: string;
  at: string;
  url: string | null;
  /** What was sent out, to tell whether anything changed since. */
  fields: Partial<PostFields>;
  bodies: Record<string, number>;
}

/**
 * Where things are kept. What is in a site's space is on its way to readers: a
 * draft, or out already. What is in a space for notes never leaves it, unless
 * the owner hands somebody a link. All of this can change later, see spaces.ts.
 */
export interface SpaceFields {
  /** Empty for the interface's own word for its kind. */
  name: string;
  /** An emoji, or nothing for the usual mark. */
  icon: string;
  /** Whether what is in it goes out to readers, or stays. */
  kind: 'site' | 'notes';
  /** The latest first, or as somebody puts them: then one can lie under another. Missing for what is usual for its kind, see `isByHand`. */
  sort?: 'date' | 'hand';
  /** Whether what is being written says how far along it is. Missing for what is usual for its kind, see `hasSteps`. */
  steps?: boolean;
  /** The lowest first. */
  order: number;
  /** Where its posts end up: `https://example.com/blog/{slug}`, also with `{year}`, `{month}` and `{day}`. Empty for this server's own pages. */
  address: string;
  /** Where on earth those days begin and end. Empty for UTC in the address, and for where the owner is in what readers see. */
  zone: string;
  /** Whether this server's own pages show its posts too, once they are somewhere else. Missing for yes. */
  reader?: boolean;
  /** Whether agents get its posts as Markdown. Missing for yes. */
  markdown?: boolean;
  /** The same for a translation: `https://example.com/{lang}/blog/{slug}`. */
  translation: string;
  /** Where its pages are, such as an About: `https://example.com/{slug}`. Empty for the address of its posts. */
  pages: string;
  /** The site's page for a post that is not out yet: `https://example.com/draft/{key}/{lang}`. Empty for this server's own. */
  draft: string;
  /** Names of the blocks the site draws in its own way. It gets those as they are written, the others finished. */
  draws: string[];
  /** The service that draws a picture for shared links where a post has no cover, see card.ts. Empty for none. */
  card: string;
  /** The look it is asked for. Empty for its usual one. */
  cardTheme: string;
  /** Whether it also draws over the cover of a post that has one. A post can say otherwise. */
  cardOver: boolean;
  /** What the site wants to know of a post besides, see fields.ts. */
  fields: BlockField[];
  /** The page that says how things are written there, for agents to keep to: a post's id. Empty or missing for none. */
  conventions?: string;
  /** The template that what somebody begins there starts as, by its id as in `follows`. Empty or missing for none. */
  begins?: string;
}
type Manner = Pick<SpaceFields, 'kind' | 'sort' | 'steps'>;
/** Whether somebody puts them in order and under one another. */
export const isByHand = ({ kind, sort }: Manner): boolean => (sort ? sort === 'hand' : kind === 'notes');
export const hasSteps = ({ kind, steps }: Manner): boolean => steps ?? kind === 'site';
/** Whether what is in it is somewhere on its way. Where nothing goes out and nobody says how far along it is, there is nothing to tell. */
export const tellsState = (space: Manner): boolean => space.kind === 'site' || hasSteps(space);
/** Putting something elsewhere among the others is no work on it, so it is not the latest for that. */
export const onlyMoves = (set: object): boolean => { const keys = Object.keys(set); return keys.length > 0 && keys.every((key) => key === 'under' || key === 'order'); };
/** The one that is always there: the site this server was set up for. */
export const MAIN = 'default';
/**
 * Where a post seems to be kept to somebody it was shared with alone: they are
 * not told of the space it is in.
 */
export const LENT = { site: 'shared-site', notes: 'shared-notes' } as const;
export const isLent = (space: string): boolean => space === LENT.site || space === LENT.notes;
export const NEW_SPACE: SpaceFields = { name: '', icon: '', kind: 'notes', order: 0, address: '', zone: '', translation: '', pages: '', draft: '', draws: [], card: CARD_SERVICE, cardTheme: '', cardOver: false, fields: [] };

/** How far along a draft is, in the order it goes through them. Once it is out, the site tells. */
export const STAGES = ['idea', 'writing', 'revising', 'ready'] as const;
export type Stage = (typeof STAGES)[number];

export const VISIBILITIES = ['public', 'page', 'unlisted'] as const;
/** Whom a text with a paywall in it goes on for. */
export const PAYWALLS = ['paid', 'members'] as const;

/** What a text can be kept as, to be used again. */
export const KEPT_AS = ['template', 'snippet'] as const;
export type KeptAs = (typeof KEPT_AS)[number];

export interface PostFields {
  /** The space it is kept in. */
  space: string;
  /** The note it lies under, in a space for notes. Empty at the top. */
  under: string;
  /** Among the notes beside it, the lowest first. */
  order: number;
  /** The last part of the address, one for every language. */
  slug: string;
  status: 'draft' | 'published';
  stage: Stage;
  /** Out of the way until this day, such as `2026-05-01`, or `someday`. Empty when it is not. The stage stays, for when it comes back. */
  deferred: string;
  /**
   * Page: open to everybody and to searches, but no post, so it is in no list,
   * such as an About. Unlisted: anyone with the address can read it, no list or
   * search shows it.
   */
  visibility: (typeof VISIBILITIES)[number];
  /** Who reads on below the paywall, one answer for every language. It says nothing as long as no text has one: see text/paywall.ts. */
  paywall: (typeof PAYWALLS)[number];
  featured: boolean;
  /** Tag ids, the main one first. */
  tags: string[];
  /** Ids from the settings, in the order they are named. Empty: whoever is first there. */
  authors: string[];
  /** The language it is written in. */
  lang: string;
  /** The others it comes in. One taken off here keeps its text, out of sight and out of what readers get. */
  langs: string[];
  /** Those of them that stay in when it goes out. Readers keep what they had in such a language, or have nothing in it. */
  keptBack: string[];
  credits: Credit[];
  /** The cover: in lists, on shared cards, and on top of the page where the site puts one. */
  shareImage: string;
  shareImageAlt: string;
  /** What is written under it. */
  shareImageCaption: string;
  shareImageBy: PictureBy | null;
  /** Whether the picture for shared links is drawn over it. As its site has it when null. */
  cardOver: boolean | null;
  /** Where this text first appeared, when that is elsewhere. */
  canonical: string;
  noindex: boolean;
  /** Who may answer it. The comments themselves live elsewhere. */
  comments: 'open' | 'verified' | 'closed';
  publishedAt: string | null;
  archivedAt: string | null;
  /** How it lies on paper, where that is not as usual. */
  sheet: PageSetup | null;
  /** How its headings count themselves, see text/numbering.ts. Empty where they do not. */
  numbering: Numbering;
  /** On paper alone: a student number is nothing for a site. */
  facts: Fact[];
  /** The template it follows while it is a draft: a post's id, or that of one that is there from the start. Empty for none. */
  follows: string;
  title: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  /** Kept to be used again, and no post: a template that others begin as, or a snippet that is put into them. Missing for all others, and never changed later. */
  keptAs?: KeptAs;
  [byLanguage: `${ByLanguage}:${string}`]: string;
  /** What the original was when this language was last brought up to it: see behind.ts. */
  [made: `madeFrom:${string}`]: string;
  /** The answer to a field its site has, one for every language. */
  [own: `own:${string}`]: string;
}

export const BY_LANGUAGE = ['title', 'excerpt', 'seoTitle', 'seoDescription'] as const;
export type ByLanguage = (typeof BY_LANGUAGE)[number];

export interface TagFields {
  slug: string;
  name: string;
  /** What a site puts behind its name. Readers see another one at once, and no post has to go out again for it. */
  image: string;
  imageBy: PictureBy | null;
  [byLanguage: `name:${string}`]: string;
}
/** What of a tag is with readers as soon as it is changed, so it takes the permission to publish. */
export const AT_ONCE = ['image', 'imageBy'] as const;

export const FONTS = ['sans', 'serif', 'kai', 'mono'] as const;
export type Font = (typeof FONTS)[number];

/** What the owner chose, the same on every screen. */
export interface SettingsFields {
  name: string;
  /** The site's own, shown in the corner. Inkstone's when empty. */
  logo: string;
  /** The logo is one ink on nothing, so it takes the colour of the text. */
  logoInk: boolean;
  /** `#rrggbb`, or empty for plain ink. */
  accent: string;
  /** The languages posts can come in, the usual one first. */
  languages: string[];
  /** Whether a new post starts out with all of them, or with the first alone. */
  translate: boolean;
  /** Whoever posts can be by, the usual one first. */
  authors: Author[];
  /** What texts are written in here. Readers see the site's own. */
  font: Font;
  // What not every site has.
  music: boolean;
  credits: boolean;
  comments: boolean;
}
/** The one record of its kind. */
export const SETTINGS = 'settings';
export const NEW_SETTINGS: SettingsFields = {
  name: 'Inkstone', logo: '', logoInk: false, accent: '', languages: ['en'], translate: false, authors: [], font: 'sans', music: false, credits: false, comments: false,
};

export type ReleaseState =
  /** The site has been told. */
  | 'sent'
  /** The page a reader gets is this one. */
  | 'live'
  /** It should have been there by now. */
  | 'late'
  | 'failed'
  /** A later one took its place before it got there. */
  | 'replaced';

export interface ReleaseFields {
  post: string;
  /** The site it went to. */
  space: string;
  kind: 'publish' | 'unpublish';
  state: ReleaseState;
  by: string;
  url: string | null;
  error: string | null;
  liveAt: string | null;
  /** Whether readers had it in their lists before this. */
  before?: boolean;
  /** Nobody is told of it: there is no hook and no repository. The site has to look by itself. */
  quiet?: boolean;
  /** The agent that had asked for it, where somebody else sent it out. */
  asker?: string;
}

/** What an agent would put where its remark stands. */
export interface Edit {
  /** Blocks, or pieces of one line, as the editor writes them. */
  content: object[];
  inline: boolean;
}

/** Other words for a title or the like. */
export interface Wish { field: string; words: string }

/** Something said in the margin, between the owner and agents. Readers never see it. */
export interface RemarkFields {
  post: string;
  /** The text it stands beside. */
  body: string;
  /** The remark this answers, or null for one that opens a thread. */
  parent: string | null;
  /** Where it holds on to the text (see places.ts). Empty when it is about the whole. */
  start: string;
  end: string;
  /** The words it was put on, for when they are gone. */
  quote: string;
  text: string;
  /** A change waiting for a yes. */
  edit: Edit | null;
  /** The same for a field of the post: what somebody wrote there while somebody else did. */
  wish: Wish | null;
  /** How the thread ended: talked out, the change made, or the change turned down. */
  closed: 'done' | 'taken' | 'left' | null;
  /** The agent it is put to, by name. Null when it is put to nobody. */
  asks: string | null;
}
export const NEW_REMARK: RemarkFields = { post: '', body: '', parent: null, start: '', end: '', quote: '', text: '', edit: null, wish: null, closed: null, asks: null };

/** A link that lets anyone who has it read a note. Without one the address is kept all the same, and whoever opens it can ask to be let in. */
export interface Shared {
  key: string;
  at: string;
  /** Whether they may answer in the margin, under a name they give. */
  remarks: boolean;
  /** Whether they come in to write, once they have said who they are. */
  write?: boolean;
  /** Whether all the pages under it come along, also those made later. */
  under?: boolean;
  /** Asked of whoever opens it. Made here and never somebody's own password, so it is kept as it is and can be read again. */
  code?: string;
}
/** What is asked of such a link. What is left out stays as it was. */
export interface ShareHow { remarks?: boolean; write?: boolean; under?: boolean; code?: boolean }

interface Dated { id: string; createdAt: string; updatedAt: string }
/** An agent that may not publish asks the owner to. */
export interface Asked { by: string; at: string; note: string }
/** When it goes out by itself. */
export interface Due {
  at: string;
  by: string;
  /** Who changed it since without being allowed to publish. It stays in until somebody who is has agreed. */
  held: string[];
  /** Why it did not go out when it was time: `right` when whoever chose the time may not publish any more, `failed` when it went wrong time after time. */
  trouble: 'changed' | 'issues' | 'right' | 'failed' | null;
  /** How often it has gone wrong so far, and from when on it is tried once more. */
  tries?: number;
  again?: string;
}
/** What agents changed that the owner has not looked at yet. */
export interface Unread {
  by: string[];
  at: string;
  /** The texts and the fields they touched. */
  bodies: string[];
  fields: string[];
  /** What it was all for, each once. */
  jobs?: Job[];
}
/** What an agent was at, which may go through many posts. `why`: in its own words, or empty. */
export interface Job { by: string; why: string; at: string }
/** What one of them did, with how each field was and what they made of it. */
export interface Part { by: string; at: string; bodies: string[]; fields: Record<string, { from: unknown; to: unknown }> }
export type Post = PostFields & Dated & {
  live: Live | null;
  asked: Asked | null;
  due: Due | null;
  unread: Unread | null;
  /** The agent that began it, or null when the owner did. */
  madeBy: string | null;
  shared: Shared | null;
};
/** `says`: what its site says of itself, for all that is not set here. See says.ts. `shared`: the link that opens all of it. */
export type Space = SpaceFields & Dated & { says?: Says | null; shared?: Shared | null };
export type Tag = TagFields & Dated;
export type Release = ReleaseFields & Dated;
export type Settings = SettingsFields & Dated;
export type Block = BlockFields & Dated;
/**
 * `by`: `owner`, an agent's name, or `guest` for one who came by a link and is who they say.
 * `heard`: when it reached the agent it is put to.
 */
export type Remark = RemarkFields & Dated & { by: string; guest: { id: string; name: string } | null; heard: string | null };

export interface Models { post: Post; tag: Tag; release: Release; settings: Settings; remark: Remark; space: Space; block: Block }
export type ModelName = keyof Models;
/** The ones a browser or an agent may change. */
export type Writable = Exclude<ModelName, 'release'>;
export const isWritable = (model: string): model is Writable => Object.hasOwn(CHECKS, model);

export const NEW_POST: PostFields = {
  space: MAIN, under: '', order: 0,
  slug: '', status: 'draft', stage: 'writing', deferred: '', visibility: 'public', paywall: 'paid', featured: false, tags: [], authors: [], lang: 'en', langs: [], keptBack: [], credits: [],
  shareImage: '', shareImageAlt: '', shareImageCaption: '', shareImageBy: null, cardOver: null, canonical: '', noindex: false, comments: 'open', publishedAt: null, archivedAt: null, sheet: null, numbering: '', facts: [], follows: '',
  title: '', excerpt: '', seoTitle: '', seoDescription: '',
};

/** What each kind of record starts with, the server's part of it too. */
export const NEW: Record<ModelName, Record<string, unknown>> = {
  post: { ...NEW_POST, live: null, asked: null, due: null, unread: null, madeBy: null, shared: null }, tag: { slug: '', name: '', image: '', imageBy: null }, release: {}, settings: { ...NEW_SETTINGS }, remark: { ...NEW_REMARK, by: 'owner', guest: null, heard: null }, space: { ...NEW_SPACE, says: null, shared: null },
  block: { ...NEW_BLOCK },
};

export const ID = /^[A-Za-z0-9_-]{6,64}$/u;
/** That of a change, and how often its writer went on with it. */
export const TX = /^[A-Za-z0-9_-]{6,64}(?:\.\d{1,9})?$/u;
export const LANG = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/u;
// The vowels of Hindi, Thai or Tamil are signs on the letter before them.
export const SLUG = /^(?:[\p{Ll}\p{Lo}\p{N}]\p{M}*)+(?:-(?:[\p{Ll}\p{Lo}\p{N}]\p{M}*)+)*$/u;

/** Whoever signs in, as the log names them. All the others in it are agents, a guest, or the server. */
export const OWNER = 'owner';
const PERSON = /^p_[0-9a-f-]{36}$/u;
export const newPerson = () => `p_${crypto.randomUUID()}`;
export const isPerson = (by: string): boolean => by === OWNER || PERSON.test(by);

/** Which way it runs. */
export const dirOf = (lang: string): 'rtl' | 'ltr' => (/^(?:ar|arc|ckb|dv|fa|he|iw|ks|ps|sd|ug|ur|yi)(?:-|$)|-(?:Arab|Hebr|Thaa)(?:-|$)/iu.test(lang) && !/-(?:Latn|Cyrl|Deva)(?:-|$)/iu.test(lang) ? 'rtl' : 'ltr');

/** Those that are written in Latin letters, among the ones Inkstone names. Their lines are set shorter and closer than Han characters are.
    Style sheets say them once more, and tests/letters.test.ts holds them together. */
export const LATIN = ['en', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'pl', 'cs', 'sv', 'da', 'nb', 'fi', 'hu', 'ro', 'tr', 'id', 'ms', 'tl'];
export const isLatin = (lang: string): boolean => LATIN.includes(lang.split('-', 1)[0]!.toLowerCase());

/** The document one language of a post is written in. */
export const bodyId = (post: Pick<Post, 'id' | 'lang'>, lang: string) => (lang === post.lang ? post.id : `${post.id}:${lang}`);
export const postOfBody = (body: string) => body.split(':', 1)[0]!;
export const isBody = (body: string) => {
  const [post, lang, more] = body.split(':');
  return more === undefined && ID.test(post!) && (lang === undefined || LANG.test(lang));
};

/** What `deferred` can be, besides empty. */
export const isDeferral = (value: unknown): value is string => value === 'someday' || (typeof value === 'string' && /^\d{4}-\d\d-\d\d$/u.test(value) && new Date(value).toJSON()?.slice(0, 10) === value);
/** A day by the calendar on the wall, whatever the time is elsewhere. */
export const dayOf = (date = new Date()): string => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
type Deferrable = Pick<Post, 'deferred' | 'live' | 'archivedAt'>;
/** Whether a draft is out of the way now. On its day it no longer is. Letters sort after digits, so `someday` never comes. */
export const isDeferred = ({ deferred, live, archivedAt }: Deferrable, today = dayOf()): boolean => !live && !archivedAt && deferred > today;
/** Its day has come, and nobody has said yet what is to happen with it. */
export const isBack = ({ deferred, live, archivedAt }: Deferrable, today = dayOf()): boolean => !live && !archivedAt && deferred !== '' && deferred <= today;

/** As somebody put them beside one another. */
export const byPlace = (a: Post, b: Post): number => a.order - b.order || a.createdAt.localeCompare(b.createdAt);

/** How many days a deleted post can still be had back. */
export const TRASH_DAYS = 30;

/** The pages right under one, or at the top of a space, as somebody put them in order. */
export const notesIn = (posts: readonly Post[], space: string, under = ''): Post[] =>
  posts.filter((post) => post.space === space && post.under === under && !post.archivedAt && !post.keptAs).sort(byPlace);

/** Those of a row after these were put before or after one of them, or at its end. By their ids: one that was changed meanwhile is another object. */
export function placed(row: readonly Post[], going: readonly Post[], target: string, where: 'before' | 'in' | 'after'): Post[] {
  const goes = new Set(going.map(({ id }) => id));
  const rest = row.filter(({ id }) => !goes.has(id));
  return rest.toSpliced(where === 'in' ? rest.length : rest.findIndex(({ id }) => id === target) + (where === 'after' ? 1 : 0), 0, ...going);
}

/** Everything that lies under a note, however deep. */
export function below(posts: readonly Post[], id: string): Post[] {
  const near = posts.filter((post) => post.under === id);
  return near.flatMap((post) => [post, ...below(posts, post.id)]);
}

/** Of several, those that lie under none of the others: the rest comes along with them. */
export function topmost(posts: readonly Post[], chosen: readonly Post[]): Post[] {
  const inside = new Set(chosen.flatMap(({ id }) => below(posts, id)).map(({ id }) => id));
  return chosen.filter(({ id }) => !inside.has(id));
}

/** Those above before what lies under them: what goes back to its place under another finds it there. */
export function fromTheTop(posts: readonly Post[], chosen: readonly Post[]): Post[] {
  const above = new Map(posts.map(({ id, under }) => [id, under]));
  const deep = ({ under }: Post) => { let n = 0; for (let at = under; at; at = above.get(at) ?? '') n += 1; return n; };
  return chosen.map((post) => ({ post, deep: deep(post) })).toSorted((a, b) => a.deep - b.deep).map(({ post }) => post);
}

const DATED = /\{(year|month|day)\}/gu;
/** Whether an address has the day in it, as many a WordPress and every new Hexo does. */
export const isDated = (address: string): boolean => /\{(?:year|month|day)\}/u.test(address);
export const isZone = (zone: string): boolean => { try { return Boolean(new Intl.DateTimeFormat('en', { timeZone: zone })); } catch { return false; } };
function dated(address: string, date: Date, zone: string): string {
  const parts = new Intl.DateTimeFormat('en-u-ca-gregory-nu-latn', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return address.replace(DATED, (whole, name: string) => parts.find(({ type }) => type === name)?.value ?? whole);
}

/** A page in another language: with that where the site's other translations have it. */
function abroad(pages: string, translation: string): string {
  if (pages.includes('{lang}')) return pages;
  const [, origin = '', path = ''] = pages.match(/^(https?:\/\/[^/]+)(.*)$/iu) ?? [];
  return translation.startsWith(`${origin}/{lang}/`) ? `${origin}/{lang}${path}` : `${pages.replace(/\/$/u, '')}/{lang}${pages.endsWith('/') ? '/' : ''}`;
}

/** Where readers find a post. `home` is where this server was told its first site is. */
export function addressOf(post: Pick<Post, 'slug' | 'lang' | 'space'> & Partial<Pick<Post, 'publishedAt' | 'visibility'>>, lang: string, space: (SpaceFields & Pick<Space, 'says'>) | null | undefined, home: { post: string; translation: string } | null, origin: string): string {
  const own = lang === post.lang;
  const at = space && placesOf(space);
  const mine = at?.address ? { post: at.address, translation: at.translation || at.address } : post.space === MAIN ? home : null;
  const pages = post.visibility === 'page' && at?.pages;
  const pattern = pages ? own ? pages : abroad(pages, mine?.translation ?? '') : mine?.[own ? 'post' : 'translation'] ?? `${origin}/read/${post.space === MAIN ? '' : `~${post.space}/`}{slug}${own ? '' : '/{lang}'}`;
  const address = pattern.replaceAll('{slug}', encodeURIComponent(post.slug)).replaceAll('{lang}', lang);
  return isDated(address) ? dated(address, post.publishedAt ? new Date(post.publishedAt) : new Date(), at?.zone || 'UTC') : address;
}

const hostOf = (address: string) => URL.parse(address)?.host.replace(/^www\./u, '');
/** Where a text first appeared, when that is another site. On its own site a post has one address, `own`, and an address typed in beside it can only be wrong. */
export const firstOf = (canonical: string, own: string): string => (hostOf(canonical) === hostOf(own) ? '' : canonical);

/** What a post begun now starts with. */
export const newLangs = ({ languages, translate }: SettingsFields, lang = languages[0]!): Pick<PostFields, 'lang' | 'langs'> =>
  ({ lang, langs: translate ? languages.filter((other) => other !== lang) : [] });

/** Every language a post comes in, its own first. */
export const langsOf = (post: Pick<Post, 'lang' | 'langs'>): string[] => [...new Set([post.lang, ...post.langs])];
/** Whether what is written in it stays in for now. The original never does. */
export const isKeptBack = (post: Pick<Post, 'lang' | 'langs' | 'keptBack'>, lang: string): boolean => lang !== post.lang && post.langs.includes(lang) && (post.keptBack ?? []).includes(lang);

/** Who a post is by. One that names nobody is by whoever is first in the settings. */
export function authorsOf(post: Pick<Post, 'authors'>, { authors }: Pick<SettingsFields, 'authors'>): Author[] {
  const named = (post.authors ?? []).flatMap((id) => authors.filter((author) => author.id === id));
  return named.length ? named : authors.slice(0, 1);
}

/** A field in one language. Nothing falls back here; see `said`. */
export const inLang = (post: Post, field: ByLanguage, lang: string): string =>
  (lang === post.lang ? post[field] : post[`${field}:${lang}`]) ?? '';
export const langField = (post: Pick<Post, 'lang'>, field: ByLanguage, lang: string): keyof PostFields =>
  (lang === post.lang ? field : `${field}:${lang}`);

type Check = (value: unknown) => boolean;
const text = (max: number): Check => (value) => typeof value === 'string' && value.length <= max;
const date: Check = (value) => value === null || (typeof value === 'string' && value.length < 40 && !Number.isNaN(Date.parse(value)));
const flag: Check = (value) => typeof value === 'boolean';
const oneOf = (...all: string[]): Check => (value) => all.includes(value as string);
const slug: Check = (value) => value === '' || (text(190)(value) && SLUG.test(value as string));
/** An address on the web or on this server, or nothing. Never `javascript:`. */
const address: Check = (value) => value === '' || (text(2000)(value) && /^(?:https?:\/\/|\/(?!\/))\S+$/iu.test(value as string));

const id: Check = (value) => typeof value === 'string' && ID.test(value);
const number: Check = (value) => typeof value === 'number' && Number.isFinite(value);
/** The same with `{slug}` in it, and for a translation `{lang}`. */
const pattern = (...marks: string[]): Check => (value) => value === '' || (address(value) && /^https?:/iu.test(value as string) && marks.every((mark) => (value as string).includes(mark)));

/** How many a post can come in besides its own. */
export const MOST_LANGS = 20;
export const isLang = (value: unknown): value is string => typeof value === 'string' && LANG.test(value);
const languages: Check = (value) => Array.isArray(value) && value.length <= MOST_LANGS && value.every(isLang);

const ids = (max: number): Check => (value) => Array.isArray(value) && value.length <= max && value.every((id) => typeof id === 'string' && ID.test(id));
const author = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false;
  const { id, name, url, avatar, bio, person, ...more } = value as Author;
  return typeof id === 'string' && ID.test(id) && text(80)(name) && address(url) && address(avatar) && text(500)(bio) && (person === undefined || isPerson(person)) && !Object.keys(more).length;
};

const pictureBy: Check = (value) => value === null || (typeof value === 'object' && text(200)((value as PictureBy).name) && address((value as PictureBy).url));

const CHECKS: Record<Writable, Record<string, Check>> = {
  post: {
    space: id,
    under: (value) => value === '' || id(value),
    order: number,
    slug,
    status: oneOf('draft', 'published'),
    stage: oneOf(...STAGES),
    deferred: (value) => value === '' || isDeferral(value),
    visibility: oneOf(...VISIBILITIES),
    paywall: oneOf(...PAYWALLS),
    featured: flag,
    tags: ids(30),
    authors: ids(20),
    lang: (value) => typeof value === 'string' && LANG.test(value),
    langs: languages,
    keptBack: languages,
    credits: (value) => Array.isArray(value) && value.length <= 20 && value.every((credit) =>
      typeof credit === 'object' && credit !== null && text(200)((credit as Credit).ai) && text(500)((credit as Credit).note)),
    shareImage: address,
    shareImageAlt: text(1000),
    shareImageCaption: text(1000),
    shareImageBy: pictureBy,
    cardOver: (value) => value === null || typeof value === 'boolean',
    canonical: address,
    noindex: flag,
    comments: oneOf('open', 'verified', 'closed'),
    publishedAt: date,
    archivedAt: date,
    sheet: isSetup,
    numbering: isNumbering,
    facts: (value) => Array.isArray(value) && value.length <= 20 && value.every((fact) => typeof fact === 'object' && fact !== null && Object.keys(fact).length === 2 && text(80)((fact as Fact).name) && text(500)((fact as Fact).value)),
    follows: (value) => value === '' || id(value),
    title: text(500),
    excerpt: text(2000),
    seoTitle: text(500),
    seoDescription: text(2000),
    keptAs: oneOf(...KEPT_AS),
    madeFrom: (value) => typeof value === 'string' && value.length <= 100_000 && /^[\da-z.]*$/u.test(value),
    own: text(5000),
  },
  tag: { slug, name: text(80), image: address, imageBy: pictureBy },
  space: { name: text(80), icon: text(16), kind: oneOf('site', 'notes'), sort: oneOf('date', 'hand'), steps: flag, order: number, address: pattern('{slug}'), zone: (value) => value === '' || (text(60)(value) && isZone(value as string)), reader: flag, markdown: flag, translation: pattern('{slug}', '{lang}'), pages: pattern('{slug}'), draft: pattern('{key}'), draws: (value) => Array.isArray(value) && value.length <= 200 && value.every((name) => typeof name === 'string' && /^(?:\*|[a-z][a-z0-9-]*)$/u.test(name)), card: (value) => value === '' || (pattern()(value) && readCard(value as string) === value), cardTheme: (value) => text(40)(value) && /^[a-z0-9-]*$/u.test(value as string), cardOver: flag, fields: BLOCK_CHECKS.fields, conventions: (value) => value === '' || id(value), begins: (value) => value === '' || id(value) },
  block: BLOCK_CHECKS,
  settings: {
    name: (value) => text(80)(value) && value !== '',
    logo: address,
    logoInk: flag,
    accent: (value) => value === '' || (typeof value === 'string' && /^#[0-9a-f]{6}$/u.test(value)),
    languages: (value) => languages(value) && (value as string[]).length > 0,
    translate: flag,
    authors: (value) => Array.isArray(value) && value.length <= 50 && value.every(author),
    font: oneOf(...FONTS),
    music: flag,
    credits: flag,
    comments: flag,
  },
  // A change is an agent's to propose, so neither `edit` nor `wish` is among them.
  remark: {
    post: id,
    body: (value) => typeof value === 'string' && isBody(value),
    parent: (value) => value === null || id(value),
    start: text(500),
    end: text(500),
    quote: text(2000),
    text: (value) => text(5000)(value) && (value as string).trim() !== '',
    closed: (value) => value === null || oneOf('done', 'taken', 'left')(value),
    asks: (value) => value === null || (text(100)(value) && value !== ''),
  },
};
const SPLIT: Record<Writable, readonly string[]> = { post: [...BY_LANGUAGE, 'madeFrom'], tag: ['name'], settings: [], remark: [], space: [], block: [] };

/** Whether a browser or an agent may say it, rather than this server alone. */
export const isField = (model: ModelName, key: string): boolean => isWritable(model) && Object.hasOwn(CHECKS[model], key.split(':', 1)[0]!);

/** What of `input` the record may take, or the name of the first field it may not. */
export function readFields(model: Writable, input: unknown): { fields: Record<string, unknown> } | { bad: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { bad: 'fields' };
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    const [name, lang] = key.split(':', 2) as [string, string | undefined];
    const known = Object.hasOwn(CHECKS[model], name) && (name === 'own' ? FIELD_KEY.test(lang ?? '') && key === `own:${lang}` : lang === undefined || (SPLIT[model].includes(name) && LANG.test(lang)));
    if (!known || !CHECKS[model][name]!(value)) return { bad: key };
    fields[key] = value;
  }
  return { fields };
}

export { slugify };

/** The address a post without one is offered: from its title, and one that no other post has. */
export function slugFor(post: Post, posts: readonly Post[], now = new Date()): string {
  const words = slugify(post['title:en'] || post.title).split('-').slice(0, 8).join('-') || `post-${now.toISOString().slice(0, 10)}`;
  const taken = new Set(posts.filter(({ id }) => id !== post.id).map(({ slug }) => slug));
  for (let n = 1; ; n += 1) {
    const slug = n === 1 ? words : `${words}-${n}`;
    if (!taken.has(slug)) return slug;
  }
}

/** What readers and search engines are told, with the usual stand-ins. */
export function said(post: Post, lang: string, opening = '') {
  const title = inLang(post, 'title', lang) || post.title;
  const excerpt = inLang(post, 'excerpt', lang);
  return {
    title: inLang(post, 'seoTitle', lang) || title,
    description: inLang(post, 'seoDescription', lang) || excerpt || opening,
  };
}

/** The fields a reader can notice. */
export function outward(post: Post): Partial<PostFields> {
  const { id: _i, createdAt: _c, updatedAt: _u, live: _l, asked: _q, due: _w, unread: _r, madeBy: _m, shared: _h, status: _s, stage: _g, deferred: _d, archivedAt: _a, space: _p, under: _n, order: _o, sheet: _t, facts: _f, follows: _e, keptAs: _k, keptBack: _b, ...fields } = post;
  return Object.fromEntries(Object.entries(fields).filter(([key]) => !key.startsWith('madeFrom:'))) as Partial<PostFields>;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

/** Whether what is out there is still what is here. */
export function hasNews(post: Post, revisions: Record<string, number>): boolean {
  if (!post.live) return false;
  // A language with nothing written in it yet is nothing a reader can miss.
  const written = (langs: string[]) => langs.filter((lang) => revisions[bodyId(post, lang)] && !isKeptBack(post, lang));
  const now: Record<string, unknown> = { ...outward(post), langs: written(post.langs) };
  // A field that did not exist back then stood at its default.
  const then: Record<string, unknown> = { ...post.live.fields, langs: written(post.live.fields.langs ?? NEW_POST.langs) };
  const past = (key: string) => (key in then ? then[key] : NEW_POST[key as keyof PostFields]);
  if ([...new Set([...Object.keys(now), ...Object.keys(then)])].some((key) => !isKeptBack(post, key.split(':')[1] ?? '') && !same(now[key], past(key)))) return true;
  return langsOf(post).filter((lang) => !isKeptBack(post, lang)).map((lang) => bodyId(post, lang)).some((body) => revisions[body] !== undefined && revisions[body] !== (post.live!.bodies[body] ?? 0));
}
