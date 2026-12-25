// One post as a file to hand on: for Word, or as pages a browser prints or keeps
// as a PDF. Both are made of what readers would get, as it stands now.

import { settled } from '../../../../typst/src/setup.ts';
import { toTypst, type Source } from '../../../../typst/src/write.ts';
import { underCover } from '../../shared/caption.ts';
import { dayIn } from '../../shared/card.ts';
import { langsOf, inLang, type Post } from '../../shared/model.ts';
import { MEDIA_NAME } from '../files.ts';
import type { Files } from '../files.ts';
import type { Links } from '../links.ts';
import type { Published, Releases } from '../release.ts';
import type { Shelf } from '../blocks.ts';
import type { Store } from '../store.ts';
import { begin, fetchOut } from '../face.ts';
import { withAudio } from '../speech/player.ts';
import { renderPages } from './print.ts';
import { asWord, type Picture, type Sheet } from './word.ts';

/** What a post can be taken away as, besides Markdown. */
export const KINDS = ['word', 'pdf', 'typst'] as const;
export type Kind = (typeof KINDS)[number];
export const isKind = (value: unknown): value is Kind => KINDS.some((kind) => kind === value);
export const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const LIMIT = 40 * 1024 * 1024;
const TIMEOUT = 15_000;

/** How large a picture is, from the first of its bytes. Null for what Word does not show. */
export function measure(bytes: Uint8Array): { w: number; h: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length < 24) return null;
  if (at(1, 4) === 'PNG') return { w: view.getUint32(16), h: view.getUint32(20) };
  if (at(0, 3) === 'GIF') return { w: view.getUint16(6, true), h: view.getUint16(8, true) };
  if (view.getUint16(0) !== 0xFFD8) return null;
  for (let from = 2; from + 9 < bytes.length;) {
    if (bytes[from] !== 0xFF) return null;
    const mark = bytes[from + 1]!;
    if (mark >= 0xC0 && mark <= 0xCF && mark !== 0xC4 && mark !== 0xC8 && mark !== 0xCC) return { w: view.getUint16(from + 7), h: view.getUint16(from + 5) };
    from += 2 + view.getUint16(from + 2);
  }
  return null;
}

/** What Typst can show, by its first bytes. */
function kindOf(bytes: Uint8Array): string | null {
  const start = String.fromCharCode(...bytes.subarray(0, 64));
  return start.startsWith('\x89PNG') ? 'png' : start.startsWith('\xFF\xD8\xFF') ? 'jpg' : start.startsWith('GIF8') ? 'gif' : start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP' ? 'webp' : /^\s*(?:<\?xml|<!--|<svg)/u.test(start) ? 'svg' : null;
}
const NOTHING = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#f1f0ed"/></svg>';

export class Sheets {
  constructor(private store: Store, private releases: Releases, private shelf: Shelf, private links: Links, private files: Files, private outside: (post: Published) => Published, private origin: string, private zone: (space: string) => string) {}

  /** What the file is called: as the post is, since a person will look for it. */
  name(post: Post, lang: string, ending: string): string {
    const title = (inLang(post, 'title', lang) || post.title).replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/gu, ' ').replace(/^[.\s]+|[.\s]+$/gu, '').slice(0, 80);
    return `${title || post.slug || 'untitled'}.${ending}`;
  }

  private async sheet(post: Post, wanted: string, kind: Kind): Promise<Sheet> {
    const lang = langsOf(post).includes(wanted) ? wanted : post.lang;
    await this.releases.ready(post);
    const composed = this.releases.compose(post, 'draft');
    // Nobody listens to paper.
    composed.texts = Object.fromEntries(Object.entries(composed.texts).map(([code, said]) => [code, withAudio(said, null, code, false)]));
    const given = this.shelf.give(composed, { draws: new Set(), plain: kind !== 'pdf' });
    // A page is read where readers are; what goes into a file is taken from here.
    const now = kind !== 'pdf' ? this.links.outside(given) : this.outside(given);
    const text = now.texts[lang] ?? now.texts[now.lang]!;
    const note = this.store.kindOf(post) !== 'site';
    const authors = note ? [] : now.authors.map(({ name }) => name).filter(Boolean);
    const day = dayIn(post.publishedAt ?? post.updatedAt, lang, this.zone(post.space));
    return {
      title: text.title,
      about: post.visibility === 'page' ? '' : [...authors, day].join(' · '),
      date: day,
      setup: post.sheet,
      facts: post.facts.filter(({ value }) => value.trim()),
      numbering: post.numbering,
      authors,
      description: text.excerpt,
      lang,
      cover: now.shareImage ? { src: now.shareImage, alt: now.shareImageAlt, caption: underCover(now, lang) } : null,
      html: text.html,
    };
  }

  /** Its own, that of its look, or the site's. */
  private fontOf = (post: Post) => settled(post.sheet).font ?? this.store.settings.font;

  async word(post: Post, lang: string): Promise<Uint8Array> {
    return asWord(await this.sheet(post, lang, 'word'), this.fontOf(post), this.picture);
  }

  /** Pages to print, which ask for it by themselves. */
  async pages(post: Post, lang: string): Promise<string> {
    return renderPages(await this.sheet(post, lang, 'pdf'), { ...this.store.settings, font: this.fontOf(post) }, this.origin);
  }

  /** What Typst lays out on pages. */
  async typst(post: Post, lang: string): Promise<Source> {
    return toTypst(await this.sheet(post, lang, 'typst'), { font: this.store.settings.font });
  }

  /** The same for a page of the app, which cannot read a picture that lies on another site. */
  async near(post: Post, lang: string): Promise<Source> {
    const { main, pictures } = await this.typst(post, lang);
    const here = `${this.origin}/media/`;
    return { main, pictures: Object.fromEntries(Object.entries(pictures).map(([name, src]) => [name, src.startsWith(here) ? src.slice(this.origin.length) : src.startsWith('data:') ? src : `/api/pages/${encodeURIComponent(post.id)}/picture?of=${encodeURIComponent(src)}&lang=${encodeURIComponent(lang)}`])) };
  }
  /** One of those, and nothing that is not in the text. */
  async far(post: Post, lang: string, src: string): Promise<Uint8Array<ArrayBuffer> | null> {
    return Object.values((await this.typst(post, lang)).pictures).includes(src) ? this.taken(src).catch(() => null) : null;
  }

  /** The source and its pictures, for a folder of its own. */
  async folder(post: Post, lang: string): Promise<{ path: string; bytes: Uint8Array | string }[]> {
    const { main, pictures } = await this.typst(post, lang);
    let source = main;
    const files = await Promise.all(Object.entries(pictures).map(async ([name, src]) => {
      const bytes = src.startsWith('data:') ? new TextEncoder().encode(decodeURIComponent(src.slice(src.indexOf(',') + 1))) : await this.taken(src).catch(() => null);
      const kind = bytes && kindOf(bytes);
      const drawn = kind ? bytes : bytes && await this.files.forWord(bytes);
      const ending = drawn && kindOf(drawn);
      // Without one Typst would show no page at all.
      const [path, data] = ending ? [name.replace(/\w+$/u, ending), drawn] : [name.replace(/\w+$/u, 'svg'), NOTHING];
      source = source.replaceAll(JSON.stringify(name), JSON.stringify(path));
      return { path, bytes: data };
    }));
    return [{ path: 'main.typ', bytes: source }, ...files];
  }

  private picture = async (src: string): Promise<Picture | null> => {
    try {
      const bytes = await this.bytes(new URL(src, this.origin).href);
      const drawn = bytes && await this.files.forWord(bytes);
      const size = drawn && measure(drawn);
      return size ? { data: drawn, ...size } : null;
    } catch (error) {
      // The rest of the text is worth having without it.
      console.error('picture', src, error);
      return null;
    }
  };

  /** A picture as it is. */
  taken = (src: string) => this.bytes(new URL(src, this.origin).href);

  private async bytes(address: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const own = address.startsWith(`${this.origin}/media/`) ? address.slice(this.origin.length + 7).split('?')[0]! : null;
    if (own !== null) {
      const file = MEDIA_NAME.test(own) ? await this.files.open(own) : null;
      return file && new Response(await file.stream()).bytes();
    }
    if (!/^https?:/u.test(address)) return null;
    const found = await fetchOut(address, AbortSignal.timeout(TIMEOUT), { Accept: 'image/jpeg,image/png,image/*;q=0.8' });
    if (!found?.response.ok) { await found?.response.body?.cancel(); return null; }
    const bytes = await begin(found.response, LIMIT);
    return bytes.length < LIMIT ? new Uint8Array(bytes) : null;
  }
}
