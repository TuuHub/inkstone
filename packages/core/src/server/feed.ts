// What the built-in pages tell machines: a feed for whoever follows them, and a
// map for search engines and one for agents. A site of one's own has its own.

import { indexOf } from '../../../text/src/document.ts';
import type { Published } from './release.ts';

const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => `&#${letter.charCodeAt(0)};`)
  // XML has no way to say these at all.
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, '');
const LATEST = 30;
const isListed = ({ visibility }: Published) => visibility === 'public';

/** Those that a feed has in it, the newest first. */
export const latest = (posts: Published[]): Published[] => posts.filter(isListed).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, LATEST);

/** Atom, with the whole of each text. `posts`: finished plainly. */
export function feedOf(posts: Published[], { name, home, feed }: { name: string; home: string; feed: string }): string {
  const listed = latest(posts);
  const updated = listed.map((post) => post.updatedAt).sort().at(-1) ?? new Date(0).toISOString();
  const entries = listed.map((post) => {
    const text = post.texts[post.lang]!;
    return `<entry xml:lang="${escape(post.lang)}"><id>${escape(`${home}#${post.id}`)}</id><title>${escape(text.title)}</title><link href="${escape(text.url ?? '')}"/>`
      + `<published>${escape(post.publishedAt)}</published><updated>${escape(post.updatedAt)}</updated>`
      + (post.authors ?? []).filter((author) => author.name).map((author) => `<author><name>${escape(author.name)}</name>${/^https?:/u.test(author.url) ? `<uri>${escape(author.url)}</uri>` : ''}</author>`).join('')
      + post.tags.map((tag) => `<category term="${escape(tag.slug || tag.name)}" label="${escape(tag.names[post.lang] ?? tag.name)}"/>`).join('')
      + (text.seo.description ? `<summary>${escape(text.seo.description)}</summary>` : '')
      + `<content type="html">${escape(text.html)}</content></entry>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><id>${escape(home)}</id><title>${escape(name)}</title><updated>${escape(updated)}</updated>`
    + `<link rel="self" type="application/atom+xml" href="${escape(feed)}"/><link href="${escape(home)}"/><author><name>${escape(name)}</name></author>${entries.join('')}</feed>`;
}

/** Every page that wants to be found, in each of its languages. */
export function mapOf(posts: Published[]): string {
  const pages = posts.filter((post) => post.visibility !== 'unlisted' && !post.noindex && !post.canonical).flatMap((post) => {
    const all = Object.entries(post.texts).filter(([, { url }]) => url);
    const others = all.length > 1 ? all.map(([lang, { url }]) => `<xhtml:link rel="alternate" hreflang="${escape(lang)}" href="${escape(url!)}"/>`).join('') : '';
    return all.map(([, { url }]) => `<url><loc>${escape(url!)}</loc><lastmod>${escape(post.updatedAt)}</lastmod>${others}</url>`);
  });
  return `<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${pages.join('')}</urlset>`;
}

/** The posts and pages for agents, each where its Markdown is. `home`: where the built-in pages begin. */
export function listFor(posts: Published[], name: string, home: string): string {
  const found = posts.filter((post) => post.visibility !== 'unlisted' && !post.noindex);
  const of = (kind: Published['visibility']) => found.filter(({ visibility }) => visibility === kind)
    .map(({ slug, lang, texts }) => ({ title: texts[lang]!.title, url: `${home}/${encodeURIComponent(slug)}.md`, description: texts[lang]!.seo.description }));
  return indexOf({ title: name, parts: [{ title: 'Posts', pages: of('public') }, { title: 'Pages', pages: of('page') }] });
}
