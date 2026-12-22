// A plain public site, for when no other one is connected. It is also the
// shortest example of what a site has to do: show what is published, and carry
// the release id so that Inkstone can see it arrived.

import type { SettingsFields } from '../shared/model.ts';
import type { Song } from '../shared/outside.ts';
import type { Config } from './config.ts';
import type { Published, PublishedText } from './release.ts';

const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
const day = (date: string, lang: string) => new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(new Date(date));

const STYLE = `
:root{color-scheme:light dark;--ink:#1c1b1a;--soft:#6b6964;--line:#0001;--paper:#fcfcfa}
@media(prefers-color-scheme:dark){:root{--ink:#ecebe8;--soft:#9b9993;--line:#fff2;--paper:#131312}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.8 system-ui,'PingFang SC','Noto Sans CJK SC',sans-serif}
main{max-width:40rem;margin:0 auto;padding:4.5rem 1.25rem 7rem}
a{color:inherit;text-decoration-color:var(--soft);text-underline-offset:.2em}
h1{font-size:1.9rem;line-height:1.35;margin:0 0 .5rem}h2{font-size:1.3rem;margin:2.5em 0 .6em}h3{font-size:1.1rem;margin:2em 0 .5em}
.meta{color:var(--soft);font-size:.9rem;margin:0 0 2.5rem}
.meta a{margin-inline-start:1em}
img,video,iframe{max-width:100%;height:auto;border-radius:8px}iframe{width:100%;aspect-ratio:16/9;border:0}
figure{margin:2rem 0}figcaption{color:var(--soft);font-size:.9rem;text-align:center;margin-top:.5rem}
blockquote{margin:1.5rem 0;padding-inline-start:1rem;border-inline-start:2px solid var(--line)}
pre{overflow:auto;padding:1rem;border-radius:8px;background:var(--line);font-size:.85rem;line-height:1.6}
hr{border:0;border-top:1px solid var(--line);margin:2.5rem 0}
li>p{margin:.25em 0}
ul.posts{list-style:none;padding:0}ul.posts li{display:flex;gap:1rem;justify-content:space-between;padding:.6rem 0}ul.posts time{color:var(--soft);font-size:.9rem;white-space:nowrap}
.notes{margin-top:3rem;padding-top:1.5rem;border-top:1px solid var(--line);font-size:.9rem;color:var(--soft)}sup{line-height:0;font-size:.72em}sup a{text-decoration:none;padding:0 .15em}
.song{display:flex;gap:.9rem;align-items:center;margin:1.75rem 0;text-decoration:none}.song img{width:56px;height:56px}.song span{font-weight:400;color:var(--soft);font-size:.9rem;display:block}
`;

const page = (lang: string, head: string, body: string) => `<!doctype html>
<html lang="${escape(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}<style>${STYLE}</style></head><body><main>${body}</main></body></html>`;

/** `[^1]` and the `[^1]: …` that explains it, as links to notes at the end. */
export function withFootnotes(html: string): string {
  const notes = new Map<string, string>();
  const text = html.replace(/<p>\s*\[\^([^\]<]+)\]:\s*([\s\S]*?)<\/p>/gu, (_, label: string, note: string) => {
    if (!notes.has(label)) notes.set(label, note);
    return '';
  });
  if (!notes.size) return html;
  const order: string[] = [];
  // Code keeps what it says.
  const linked = text.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/u).map((part, index) => (index % 2 ? part : part.replace(/\[\^([^\]<]+)\]/gu, (whole, label: string) => {
    if (!notes.has(label)) return whole;
    const first = !order.includes(label);
    if (first) order.push(label);
    const number = order.indexOf(label) + 1;
    return `<sup><a href="#fn${number}"${first ? ` id="ref${number}"` : ''}>${number}</a></sup>`;
  }))).join('');
  const list = order.map((label, index) => `<li id="fn${index + 1}">${notes.get(label)!} <a href="#ref${index + 1}" aria-label="↑">↑</a></li>`).join('');
  return `${linked}<ol class="notes">${list}</ol>`;
}

export function renderPost(post: Published, lang: string, text: PublishedText, songs: Map<string, Song>, config: Config): string {
  const hidden = post.noindex || post.visibility === 'unlisted';
  const head = [
    `<title>${escape(text.seo.title)}</title>`,
    `<meta name="description" content="${escape(text.seo.description)}">`,
    `<meta name="inkstone-release" content="${escape(post.release)}">`,
    hidden ? '<meta name="robots" content="noindex">' : '',
    `<link rel="canonical" href="${escape(post.canonical || text.url || '')}">`,
    ...Object.entries(post.texts).map(([other, { url }]) => `<link rel="alternate" hreflang="${escape(other)}" href="${escape(url ?? '')}">`),
    '<meta property="og:type" content="article">',
    `<meta property="og:title" content="${escape(text.seo.title)}">`,
    `<meta property="og:description" content="${escape(text.seo.description)}">`,
    `<meta property="og:url" content="${escape(text.url ?? '')}">`,
    post.shareImage ? `<meta property="og:image" content="${escape(new URL(post.shareImage, config.origin).href)}"><meta name="twitter:card" content="summary_large_image">` : '',
  ].join('');
  const others = Object.entries(post.texts).filter(([other]) => other !== lang)
    .map(([other, { url }]) => `<a hreflang="${escape(other)}" href="${escape(url ?? '')}">${escape(new Intl.DisplayNames([other], { type: 'language' }).of(other) ?? other)}</a>`).join('');
  const html = withFootnotes(text.html).replace(/<p>\[!music (\w+)=(\d+)\]<\/p>/gu, (whole, source: string, id: string) => {
    const song = songs.get(`${source}:${id}`);
    return song ? `<a class="song" href="${escape(song.url)}"><img src="${escape(song.artwork)}" alt=""><b>${escape(song.title)}<span>${escape(song.artist)}</span></b></a>` : whole;
  });
  return page(lang, head, `<article><h1>${escape(text.title)}</h1><p class="meta">${day(post.publishedAt, lang)}${others}</p>${html}</article>`);
}

export function renderList(posts: Published[], { name, languages }: SettingsFields): string {
  const rows = posts.filter((post) => post.visibility === 'public')
    .sort((a, b) => Number(b.featured) - Number(a.featured) || b.publishedAt.localeCompare(a.publishedAt))
    .map((post) => `<li><a href="${escape(post.texts[post.lang]!.url ?? '')}">${escape(post.texts[post.lang]!.title)}</a><time>${day(post.publishedAt, post.lang)}</time></li>`).join('');
  return page(languages[0]!, `<title>${escape(name)}</title>`, `<h1>${escape(name)}</h1><ul class="posts">${rows}</ul>`);
}
