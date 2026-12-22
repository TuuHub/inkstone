// A plain public site, for when no other one is connected. It is also the
// shortest example of what a site has to do: show what is published, and carry
// the release id so that Inkstone can see it arrived.

import type { SettingsFields } from '../shared/model.ts';
import { withFootnotes } from './body.ts';
import type { Config } from './config.ts';
import type { Published, PublishedText } from './release.ts';

const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
const day = (date: string, lang: string) => new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(new Date(date));

/** What the owner chose for the app holds for its pages too. */
type Look = Pick<SettingsFields, 'accent' | 'font'>;

// The measures and colours are the editor's (client/styles.css): what is written
// there looks the same here. `:where` lets whatever brings its own styles win.
const STYLE = `
:root{color-scheme:light dark;--page:light-dark(#fefefd,#191918);--ink:light-dark(#262523,#e8e6e2);--ink-2:light-dark(#65625d,#a8a59e);--ink-3:light-dark(#7a7771,#868379);--line:light-dark(rgb(38 37 35/.16),rgb(255 253 249/.16));--fill:light-dark(rgb(38 37 35/.045),rgb(255 253 249/.05));--accent:var(--ink);--on-accent:var(--page);
--sans:'Inter Variable',-apple-system,'PingFang SC','HarmonyOS Sans SC','Noto Sans CJK SC','Noto Sans SC','Microsoft YaHei',sans-serif;--code:ui-monospace,'SF Mono','JetBrains Mono',Menlo,Consolas,monospace;--writing:var(--sans)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
:root[data-font=serif]{--writing:'Source Serif 4 Variable','Songti SC','Noto Serif SC Variable',serif}:root[data-font=kai]{--writing:'LXGW WenKai','Kaiti SC',KaiTi,serif}:root[data-font=mono]{--writing:var(--code),var(--sans)}
:root[data-own]{--accent:light-dark(oklch(from var(--own) clamp(.38,l,.55) c h),oklch(from var(--own) clamp(.72,l,.84) min(c,.13) h));--on-accent:light-dark(#fff,#161615)}
*,::before,::after{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:420 16px/1.75 var(--writing);overflow-wrap:break-word;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;text-size-adjust:100%;--ink-accent:var(--accent);--ink-on-accent:var(--on-accent);--ink-fill:var(--fill);--ink-line:var(--line);--ink-soft:var(--ink-3);--ink-space:1.6em}
:root[data-font=mono] body{font-size:15px}
main{max-width:816px;margin:0 auto;padding:44px 56px 120px}
h1{margin:0;font-size:28px;font-weight:600;line-height:1.36;letter-spacing:-.012em;text-wrap:pretty}:root:not([data-font=sans]) :is(h1,h2){letter-spacing:0}
a{color:inherit;text-decoration:underline 1.5px color-mix(in oklab,var(--accent) 60%,transparent);text-underline-offset:.22em}a:hover{text-decoration-color:var(--accent)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:3px}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;margin:8px 0 28px;font:450 13px/20px var(--sans);color:var(--ink-3);font-variant-numeric:tabular-nums}
.meta a{text-decoration:none}.meta a:hover{color:var(--ink)}.by{display:inline-flex;align-items:center;gap:6px;color:var(--ink)}.face{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--fill);font-size:9px;font-style:normal;font-weight:600;line-height:1;color:var(--ink-2);object-fit:cover}
.cover{margin:0 0 24px}.cover img{display:block;width:100%;aspect-ratio:2.35;border-radius:10px;background:var(--fill);object-fit:cover}
figcaption{margin:10px 0 0;font:420 13.5px/21px var(--sans);color:var(--ink-3);text-align:center}figcaption a{text-decoration:underline 1px var(--line);text-underline-offset:3px}
:where(.prose)>*{margin:0 0 .9em}
:where(.prose) :is(h2,h3,h4){scroll-margin-top:24px;font-weight:600;line-height:1.45;text-wrap:pretty}
:where(.prose) h2{margin:1.75em 0 .5em;font-size:22px;letter-spacing:-.008em}:where(.prose) h3{margin:1.6em 0 .5em;font-size:18px}:where(.prose) h4{margin:1.4em 0 .4em;font-size:16px}
.prose>:first-child{margin-top:0}
strong{font-weight:640}
:where(.prose) :is(ul,ol){padding-inline-start:1.6em}:where(.prose) :is(li,blockquote,.kg-callout-text,.kg-toggle-content) :is(ul,ol){margin-block:0}
ul{list-style:disc}li::marker{color:var(--ink-3);font-variant-numeric:tabular-nums}
li>p{margin:0 0 .25em}
.prose .contains-task-list.contains-task-list{padding:0;list-style:none}.prose .task-list-item{display:flex;gap:10px}.prose .task-list-item>div>p{margin:0 0 .25em}.prose .task-list-item[data-checked=true]>div>p{color:var(--ink-3)}
.prose .task-list-item>input{appearance:none;flex:none;width:16px;height:16px;margin:calc((1lh - 16px)/2) 0 0;font:inherit;border:1.5px solid color-mix(in oklab,var(--ink-3) 60%,transparent);border-radius:5px}
.prose .task-list-item>input:checked{border-color:var(--accent);background:var(--accent)}
.prose .task-list-item>input:checked::after{content:'';display:block;height:100%;background:var(--on-accent);mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 13 13'%3E%3Cpath d='M3 6.8l2.4 2.4L10 4.2' fill='none' stroke='%23000' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/100% no-repeat}
blockquote{margin-inline:0;padding-inline-start:18px;border-inline-start:2px solid var(--line);color:var(--ink-2)}blockquote>p{margin:0 0 .6em}blockquote>p:last-child{margin:0}
code{padding:.12em .36em;border-radius:5px;background:var(--fill);font:.875em var(--code)}
pre{padding:14px 16px;border-radius:9px;background:var(--fill);font:13px/1.65 var(--code);overflow-x:auto;scrollbar-width:thin;scrollbar-color:var(--line) transparent}pre code{padding:0;background:none;font:inherit}
hr{margin:2em 0;border:0;border-top:1px solid var(--line)}
img,video,iframe{max-width:100%}img,video{height:auto}iframe{width:100%;border:0;border-radius:8px}
:where(.prose)>:is(figure,.kg-card){margin:1.6em 0}
.kg-image-card img{display:block;margin-inline:auto;border-radius:8px}.kg-image-card:not(.kg-width-wide,.kg-width-full) img{width:auto;max-height:78vh}.kg-image-card:is(.kg-width-wide,.kg-width-full) img{width:100%}
@media(min-width:960px){.prose>.kg-width-wide{margin-inline:-80px}.prose>.kg-width-full{margin-inline:calc(376px - 50vw)}}
table{display:block;margin:1.5em 0;border-spacing:0;font-size:.94em;line-height:1.6;overflow-x:auto;scrollbar-width:thin;scrollbar-color:var(--line) transparent}tbody{display:table;width:100%}td,th{min-width:84px;padding:8px 12px;border-bottom:1px solid var(--line);text-align:start;vertical-align:top}th{font-weight:600}:is(td,th)>p{margin:0}
.prose .kg-callout-card{gap:14px;margin-block:1.3em;padding:13px 18px 13px 16px;border-radius:10px}.kg-callout-emoji{font-size:17px}.kg-callout-text>p{margin:0 0 .6em}.kg-callout-text>p:last-child{margin:0}
.prose .kg-callout-card-blue{background:light-dark(#e9f1f8,#1e2830)}.prose .kg-callout-card-green{background:light-dark(#eaf3ea,#1f2a22)}.prose .kg-callout-card-yellow{background:light-dark(#f9f2dc,#2e2919)}.prose .kg-callout-card-red{background:light-dark(#faebe7,#30211e)}.prose .kg-callout-card-pink{background:light-dark(#f9ebf1,#2e2027)}.prose .kg-callout-card-purple{background:light-dark(#f0ecf8,#27222f)}
.prose .kg-toggle-card{margin-block:1.1em}.kg-toggle-card summary{list-style:none}.kg-toggle-card summary::-webkit-details-marker{display:none}
.kg-toggle-card summary::before{content:'';display:inline-block;width:14px;height:14px;margin-inline-end:6px;vertical-align:-.1em;background:var(--ink-3);mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14' fill='none' stroke='%23000' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 3 4 4-4 4'/%3E%3C/svg%3E") center/100% no-repeat;transition:rotate 140ms}.kg-toggle-card[open] summary::before{rotate:90deg}
.prose .kg-toggle-content{padding:4px 0 0 20px}.kg-toggle-content>p{margin:0 0 .7em}
.prose .kg-btn{min-width:88px;padding:7px 18px;border-radius:9px;background:var(--ink);color:var(--page);font:550 15px/22px var(--sans);text-align:center}
.prose .kg-audio-card{min-height:68px;padding:8px 16px 8px 8px;border-radius:12px;background:var(--fill);font-family:var(--sans)}audio::-webkit-media-controls-enclosure{background:none}.prose .kg-audio-title{padding-inline-start:10px;font-size:15px;font-weight:580;line-height:22px}
.notes{margin:3em 0 0;padding-top:1.5em;border-top:1px solid var(--line);font-size:14px;line-height:1.7;color:var(--ink-2)}sup{line-height:0;font-size:.72em;vertical-align:.42em}sup a{padding:0 .15em;color:var(--accent);text-decoration:none}
ul.posts{margin:28px 0 0;padding:0;list-style:none}ul.posts li{display:flex;gap:16px;justify-content:space-between;padding:8px 0}ul.posts a{text-decoration:none}ul.posts a:hover{text-decoration:underline 1.5px}ul.posts time{font:450 13px/28px var(--sans);color:var(--ink-3);white-space:nowrap;font-variant-numeric:tabular-nums}
@media(max-width:860px){main{padding:28px 20px 80px}}
`;

/** Letters that come as files are only asked for where they are used. Inter is what stands beside any of them. */
const letters = (font: Look['font']) => [...new Set(['sans', font])].filter((face) => face !== 'mono').map((face) => `<link rel="stylesheet" href="/faces/face-${face}.css">`).join('');

const page = (lang: string, { accent, font }: Look, head: string, body: string) => `<!doctype html>
<html lang="${escape(lang)}" data-font="${font}"${accent ? ` data-own style="--own:${escape(accent)}"` : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}${letters(font)}<style>${STYLE}</style></head><body><main>${body}</main></body></html>`;

/** Published by an earlier version, a post names nobody. */
const byline = ({ authors = [] }: Partial<Pick<Published, 'authors'>>) => {
  return authors.filter(({ name }) => name).map(({ name, url, avatar }) => {
    const said = /^https?:/u.test(url) ? `<a rel="author" href="${escape(url)}">${escape(name)}</a>` : escape(name);
    return `<span class="by">${avatar ? `<img class="face" src="${escape(avatar)}" alt="">` : `<i class="face" aria-hidden="true">${escape([...name.trim()][0]?.toUpperCase() ?? '')}</i>`}${said}</span>`;
  }).join('');
};

/**
 * Loads a draft again when the editor around it says that it has changed, and is
 * light or dark as the editor is. The frame's name says which, so that it is
 * known before anything is drawn.
 */
export const FOLLOW = "{const wear=(look)=>{if(/^inkstone:(light|dark)$/.test(look))document.documentElement.dataset.theme=look.slice(9)};wear(name);addEventListener('message',({data})=>{if(data==='inkstone:changed')location.reload();else wear(data)});parent.postMessage('inkstone:ready','*')}";

export function renderPost(post: Published, lang: string, text: PublishedText, config: Config, look: Look, draft = false): string {
  const hidden = draft || post.noindex || post.visibility === 'unlisted';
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
    draft ? `<script>${FOLLOW}</script>` : '',
    text.seo.image ? `<meta property="og:image" content="${escape(text.seo.image)}"><meta name="twitter:card" content="summary_large_image">` : '',
  ].join('');
  const others = Object.entries(post.texts).filter(([other]) => other !== lang)
    .map(([other, { url }]) => `<a hreflang="${escape(other)}" href="${escape(url ?? '')}">${escape(new Intl.DisplayNames([other], { type: 'language' }).of(other) ?? other)}</a>`).join('');
  const html = withFootnotes(text.html);
  const by = post.shareImageBy;
  const credit = by ? (/^https?:/u.test(by.url) ? `<a href="${escape(by.url)}">${escape(by.name)}</a>` : escape(by.name)) : '';
  const caption = [escape(post.shareImageCaption ?? ''), credit].filter(Boolean).join(' · ');
  const cover = post.shareImage ? `<figure class="cover"><img src="${escape(post.shareImage)}" alt="${escape(post.shareImageAlt)}">${caption && `<figcaption>${caption}</figcaption>`}</figure>` : '';
  return page(lang, look, head, `<article>${cover}<h1>${escape(text.title)}</h1><p class="meta">${byline(post)}<time datetime="${escape(post.publishedAt)}">${day(post.publishedAt, lang)}</time>${others}</p><div class="prose">${html}</div></article>${html.includes('data-widget=') ? `<script src="${escape(config.origin)}/widgets.js" defer></script>` : ''}`);
}

export function renderList(posts: Published[], settings: SettingsFields): string {
  const { name, languages } = settings;
  const rows = posts.filter((post) => post.visibility === 'public')
    .sort((a, b) => Number(b.featured) - Number(a.featured) || b.publishedAt.localeCompare(a.publishedAt))
    .map((post) => `<li><a href="${escape(post.texts[post.lang]!.url ?? '')}">${escape(post.texts[post.lang]!.title)}</a><time>${day(post.publishedAt, post.lang)}</time></li>`).join('');
  return page(languages[0]!, settings, `<title>${escape(name)}</title>`, `<h1>${escape(name)}</h1><ul class="posts">${rows}</ul>`);
}
