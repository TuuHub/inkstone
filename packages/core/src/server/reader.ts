// A plain public site, for when no other one is connected. It is also the
// shortest example of what a site has to do: show what is published, and carry
// the release id so that Inkstone can see it arrived.

import { createHash } from 'node:crypto';

import { underCover } from '../shared/caption.ts';
import { dayIn } from '../shared/card.ts';
import { fitted } from '../shared/fitted.ts';
import { dirOf, isLatin, type SettingsFields } from '../shared/model.ts';
import { withFootnotes } from '../../../text/src/footnotes.ts';
import { PAYWALL_SIGN } from '../../../text/src/paywall-sign.ts';
import { coloured } from './coloured.ts';
import type { Config } from './config.ts';
import { WIDTHS } from './files.ts';
import type { Access } from './paid.ts';
import type { Published, PublishedText } from './release.ts';

const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);

/** Cloudflare's Rocket Loader puts itself before a page's scripts unless they say no, and the rules of our pages do not let it run. Goes before `src`. */
export const AS_IT_IS = 'data-cfasync="false"';

/** Lets a script run that stands in the page itself. */
export const allowed = (script: string): string => `'sha256-${createHash('sha256').update(script).digest('base64')}'`;

/** What a text brings to a page to be more than it is by itself. */
export const scriptsFor = (html: string, origin: string): string => ([['data-widget=', 'widgets'], ['data-speech=', 'speech']] as const)
  .filter(([sign]) => html.includes(sign)).map(([, name]) => `<script ${AS_IT_IS} src="${escape(origin)}/${name}.js" defer></script>`).join('');

/** What the owner chose for the app holds for its pages too. */
type Look = Pick<SettingsFields, 'accent' | 'font'>;

// The measures and colours are the editor's (ui/src/tokens.css): what is written
// there looks the same here. `:where` lets whatever brings its own styles win.
/** Japanese as it is set in the editor (tokens.css), and what only stands still: lines that break between phrases, and commas past their end. */
const GOTHIC = ([[3, '300 499'], [5, '500 599'], [6, '600 900']] as const).map(([w, weights]) => `@font-face{font-family:'Japanese Gothic';src:local('HiraginoSans-W${w}'),local('Hiragino Sans W${w}');font-weight:${weights};unicode-range:U+3000-30FF,U+3400-4DBF,U+4E00-9FFF,U+FF00-FFEF}`).join('');
/** What is bold stays so where it is also in italics. */
const BOLD = ':where(strong,h1,h2,h3,h4) *';
const JAPANESE = `${GOTHIC}
:root:lang(ja){line-break:strict;text-autospace:normal;font-synthesis-style:none}:is(pre,code,kbd):lang(ja){text-autospace:no-autospace;text-spacing-trim:space-all}
:is(h1,h2,h3,h4):lang(ja){font-feature-settings:'palt';letter-spacing:0;word-break:auto-phrase;text-wrap:balance}p:lang(ja){hanging-punctuation:allow-end;text-wrap:pretty}@supports (hanging-punctuation:first){p:lang(ja){text-wrap:wrap}}
em:lang(ja):not(${BOLD}){font-weight:500}:root[data-font=kai] em:lang(ja){font-synthesis-style:auto}:is(a,u):lang(ja){text-underline-offset:.3em}`;
/** PingFang by its weights: Chrome otherwise takes Medium for anything over 400 (tokens.css). */
const pingfang = (family: string, of: 'SC' | 'TC') => ([['Regular', '300 499'], ['Medium', '500 599'], ['Semibold', '600 900']] as const).map(([name, weights]) => `@font-face{font-family:'${family}';src:local('PingFang${of}-${name}'),local('PingFang ${of} ${name}');font-weight:${weights};unicode-range:U+3000-30FF,U+3400-4DBF,U+4E00-9FFF,U+FF00-FFEF}`).join('');
/** Chinese as it is set in the editor, where what only stands still can also keep its commas past the end of a line. */
const CHINESE = `${pingfang('Chinese Gothic', 'SC')}
:root:lang(zh){line-break:strict;text-autospace:normal}:is(pre,code,kbd):lang(zh){text-autospace:no-autospace}p:lang(zh){hanging-punctuation:allow-end}`;
/**
 * The last two characters of a paragraph stay on one line, so that none is left
 * on the last one alone. `text-wrap: pretty` would do it too, but Safari's own
 * way of it breaks every line of Han a tenth short of the edge.
 */
const END = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{2}[、。」』》】！），：；？—’”…]*(?=\s*(?:<\/(?:a|em|strong|mark|s|u)>\s*)*<\/(?:p|li|td|figcaption|blockquote)>)/gu;
export const heldEnds = (html: string): string => html.replace(END, '<span class="together">$&</span>');
/** Latin letters are low: the larger they are, the closer their lines stand, and a line of them is shorter. The same numbers as in the editor (styles.css). */
const LATINS = `:root[data-latin]{--long:640px}[data-latin] .prose>:is(p,ul,ol,blockquote){letter-spacing:-.011em}[data-latin] h1{line-height:1.22;letter-spacing:-.02em}[data-latin] :where(.prose) h2{line-height:1.3;letter-spacing:-.018em}[data-latin] :where(.prose) h3{line-height:1.4;letter-spacing:-.014em}
[data-latin] :is(h1,h2,h3,h4){text-wrap:balance}[data-latin] p{text-wrap:pretty}[data-latin] .prose :is(pre,code,math){letter-spacing:0}[data-latin]:not([data-font=sans]) :is(.prose>:is(p,ul,ol,blockquote),h1,h2,h3){letter-spacing:0}[data-latin]:is([data-font=serif],[data-font=kai]) .prose{font-size:17px}`;
/** Scripts the faces before them do not have, sans and with serifs. The same names as in the editor (tokens.css, styles.css). */
const SCRIPTS = "'Geeza Pro','Arial Hebrew','Kohinoor Devanagari','Kohinoor Bangla','Tamil Sangam MN',Thonburi,'Segoe UI','Nirmala UI','Leelawadee UI','Noto Sans Arabic','Noto Sans Hebrew','Noto Sans Devanagari','Noto Sans Bengali','Noto Sans Tamil','Noto Sans Thai'";
const SERIF_SCRIPTS = "'Noto Naskh Arabic','Geeza Pro','Times New Roman','Noto Serif Hebrew','Noto Serif Devanagari','Devanagari MT','Noto Serif Bengali','Bangla MN','Noto Serif Tamil','Tamil MN','Noto Serif Thai',Thonburi";
const HANT = ':is(:lang(zh-Hant),:lang(zh-TW),:lang(zh-HK),:lang(zh-MO))';
const JOINED = ':is(:lang(ar),:lang(fa),:lang(he),:lang(hi),:lang(bn),:lang(ta),:lang(th))';
/** What is not said by Chinese, Japanese or Latin letters, as in the editor. The last rules are for a list, where a title is in a language of its own. */
const LETTERS = `${pingfang('Traditional Gothic', 'TC')}
:root${HANT}{--sans:'Inter Variable','Traditional Gothic',-apple-system,'PingFang TC','Noto Sans CJK TC','Noto Sans TC','Microsoft JhengHei',sans-serif}:root[data-font=serif]${HANT}{--writing:'Source Serif 4 Variable','Songti TC','Noto Serif CJK TC','Noto Serif TC',PMingLiU,${SERIF_SCRIPTS},serif}:root[data-font=kai]${HANT}{--writing:'LXGW WenKai TC','Kaiti TC',BiauKai,DFKai-SB,serif}
:root:lang(ko){--sans:'Inter Variable',-apple-system,'Apple SD Gothic Neo','Noto Sans CJK KR','Noto Sans KR','Malgun Gothic',sans-serif}:root:is([data-font=serif],[data-font=kai]):lang(ko){--writing:'Source Serif 4 Variable',AppleMyungjo,'Noto Serif CJK KR','Noto Serif KR',Batang,${SERIF_SCRIPTS},serif}
:root${JOINED}{--sans:'Inter Variable',-apple-system,${SCRIPTS},sans-serif}
[lang|=ko]{word-break:keep-all;overflow-wrap:break-word}em:lang(ko){font-synthesis-style:none}em:lang(ko):not(${BOLD}){font-weight:500}em${JOINED}{font-weight:600;font-synthesis-style:none}
:root${JOINED} :is(h1,h2,h3,.prose>*){letter-spacing:0}
:root:is(:lang(ar),:lang(fa),:lang(hi),:lang(bn),:lang(ta),:lang(th)) h1{line-height:1.5}:root:is(:lang(ar),:lang(fa),:lang(hi),:lang(bn),:lang(ta),:lang(th)) :where(.prose) :is(h2,h3){line-height:1.6}
ul.posts a:lang(zh){font-family:'Inter Variable','Chinese Gothic',-apple-system,'PingFang SC','Noto Sans CJK SC','Noto Sans SC','Chinese Fitted','Microsoft YaHei',sans-serif}ul.posts a${HANT}{font-family:'Inter Variable','Traditional Gothic',-apple-system,'PingFang TC','Noto Sans CJK TC','Noto Sans TC','Microsoft JhengHei',sans-serif}ul.posts a${JOINED}{font-family:'Inter Variable',-apple-system,${SCRIPTS},sans-serif}ul.posts a:lang(ko){font-family:'Inter Variable',-apple-system,'Apple SD Gothic Neo','Noto Sans CJK KR','Noto Sans KR','Malgun Gothic',sans-serif}`;
const STYLE = `
:root{color-scheme:light dark;--page:light-dark(#fefefd,#191918);--ink:light-dark(#262523,#e8e6e2);--ink-2:light-dark(#5c5954,#a8a59e);--ink-3:light-dark(#6e6b65,#908d83);--line:light-dark(rgb(38 37 35/.16),rgb(255 253 249/.16));--fill:light-dark(rgb(38 37 35/.045),rgb(255 253 249/.05));--accent:var(--ink);--on-accent:var(--page);--hair:1px;--long:704px;
--sans:'Inter Variable','Chinese Gothic',-apple-system,'PingFang SC','HarmonyOS Sans SC','Noto Sans CJK SC','Noto Sans SC','Chinese Fitted','Microsoft YaHei',sans-serif;--code:ui-monospace,'SF Mono','JetBrains Mono',Menlo,Consolas,monospace,'Chinese Fitted';--writing:var(--sans)}
:root:lang(ja){--sans:'Inter Variable','Japanese Gothic',-apple-system,'Hiragino Sans','Noto Sans CJK JP','Noto Sans JP','Yu Gothic UI',Meiryo,sans-serif}
@media(min-resolution:2dppx){:root{--hair:.5px;--line:light-dark(rgb(38 37 35/.2),rgb(255 253 249/.2))}}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
:root[data-font=serif]{--writing:'Source Serif 4 Variable','Songti SC','Noto Serif SC Variable',${SERIF_SCRIPTS},serif}:root[data-font=serif]:lang(ja){--writing:'Source Serif 4 Variable','Hiragino Mincho ProN','Noto Serif CJK JP','Noto Serif JP','Yu Mincho',${SERIF_SCRIPTS},serif}:root[data-font=kai]{--writing:'LXGW WenKai','Kaiti SC',KaiTi,serif}:root[data-font=mono]{--writing:var(--code),var(--sans)}
:root[data-own]{--accent:light-dark(oklch(from var(--own) clamp(.38,l,.55) c h),oklch(from var(--own) clamp(.72,l,.84) min(c,.13) h));--on-accent:light-dark(#fff,#161615)}
*,::before,::after{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:420 16px/1.75 var(--writing);overflow-wrap:break-word;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;text-size-adjust:100%;--ink-paper:var(--page);--ink-font:var(--sans);--ink-accent:var(--accent);--ink-on-accent:var(--on-accent);--ink-fill:var(--fill);--ink-line:var(--line);--ink-soft:var(--ink-3);--ink-space:1.6em}
:root[data-font=mono] body{font-size:15px}
main{max-width:calc(var(--long) + 112px);margin:0 auto;padding:44px 56px 120px}
mark{padding:.08em .12em;border-radius:3px;background:light-dark(#fbeeb4,#5a4b1c);color:inherit;box-decoration-break:clone;-webkit-box-decoration-break:clone}u{text-decoration-thickness:1px;text-underline-offset:.2em}
h1{margin:0;font-size:28px;font-weight:600;line-height:1.36;letter-spacing:-.012em}:root:not([data-font=sans]) :is(h1,h2){letter-spacing:0}
a{color:inherit;text-decoration:underline 1px color-mix(in oklab,var(--accent) 50%,transparent);text-underline-offset:.22em}a:hover{text-decoration-color:var(--accent)}
:focus-visible{outline:1px solid var(--accent);outline-offset:2px;border-radius:3px}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;margin:8px 0 28px;font:450 13px/20px var(--sans);color:var(--ink-3);font-variant-numeric:tabular-nums}h1+.prose{margin-top:28px}
.meta a{text-decoration:none}.meta a:hover{color:var(--ink)}.by{display:inline-flex;align-items:center;gap:6px;color:var(--ink)}.face{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--fill);font-size:9px;font-style:normal;font-weight:600;line-height:1;color:var(--ink-2);object-fit:cover}
.cover{--most:max(60vh,360px);margin:0 0 24px}.cover img{display:block;width:100%;height:auto;max-height:var(--most);margin-inline:auto;border-radius:10px;object-fit:contain}.cover img[style]{width:min(100%,var(--most)*var(--shape));aspect-ratio:var(--shape);background:var(--fill)}
figcaption{margin:10px 0 0;font:420 13.5px/21px var(--sans);color:var(--ink-3);text-align:center;text-wrap:balance}figcaption a{text-decoration:underline 1px var(--line);text-underline-offset:3px}
:where(.prose)>*{margin:0 0 .9em}
:where(.prose) :is(h2,h3,h4){scroll-margin-top:24px;font-weight:600;line-height:1.45}
:where(.prose) h2{margin:1.75em 0 .5em;font-size:22px;letter-spacing:-.008em}:where(.prose) h3{margin:1.6em 0 .5em;font-size:18px}:where(.prose) h4{margin:1.4em 0 .4em;font-size:16px}
.prose>:first-child{margin-top:0}
strong{font-weight:640}
:where(.prose) :is(ul,ol){padding-inline-start:1.6em}:where(.prose) :is(li,blockquote,.kg-callout-text,.kg-toggle-content) :is(ul,ol){margin-block:0}
ul{list-style:disc}li::marker{color:var(--ink-3);font-variant-numeric:tabular-nums}
li>p{margin:0 0 .25em}
.prose .contains-task-list.contains-task-list{padding:0;list-style:none}.prose .task-list-item{display:flex;gap:10px}.prose .task-list-item>div>p{margin:0 0 .25em}.prose .task-list-item[data-checked=true]>div>p{color:var(--ink-3)}
.prose .task-list-item>input{appearance:none;flex:none;width:16px;height:16px;margin:calc((1lh - 16px)/2) 0 0;font:inherit;border:1px solid color-mix(in oklab,var(--ink-3) 85%,transparent);border-radius:5px}
.prose .task-list-item>input:checked{border-color:var(--accent);background:var(--accent)}
.prose .task-list-item>input:checked::after{content:'';display:block;height:100%;background:var(--on-accent);mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 13 13'%3E%3Cpath d='M3 6.8l2.4 2.4L10 4.2' fill='none' stroke='%23000' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/100% no-repeat}
p,h1,h2,h3,h4{unicode-bidi:plaintext}pre{direction:ltr;text-align:left}code{direction:ltr;unicode-bidi:isolate}
${JAPANESE}
${CHINESE}.together{white-space:nowrap}
${LATINS}
blockquote{margin-inline:0;padding-inline-start:18px;border-inline-start:1px solid color-mix(in oklab,var(--ink) 32%,transparent);color:var(--ink-2)}blockquote>p{margin:0 0 .6em}blockquote>p:last-child{margin:0}
code{padding:.12em .36em;border-radius:5px;background:var(--fill);font:.875em var(--code)}
pre{padding:14px 16px;border-radius:10px;background:color-mix(in oklab,var(--page),var(--ink) 4%);color:light-dark(#3d3b38,#cfccc6);font:13px/1.7 var(--code);font-variant-ligatures:none;tab-size:2;overflow-x:auto;scrollbar-width:thin;scrollbar-color:var(--line) transparent}pre code{padding:0;background:none;font:inherit}
:where(.prose)>pre{margin-block:1.4em}pre:focus-visible,pre>.lines+code:focus-visible{outline-offset:-2px;border-radius:10px}pre>.lines+code:focus-visible{border-start-start-radius:0;border-end-start-radius:0}pre:has(>.lines){display:grid;grid-template-columns:auto minmax(0,1fr);padding:0}pre>.lines{min-width:48px;padding:14px 16px;font-size:12px;line-height:22.1px;color:var(--ink-3);opacity:.55;text-align:end;font-variant-numeric:tabular-nums;user-select:none}pre>.lines+code{padding:14px 16px 14px 0;border-radius:0;overflow-x:auto;scrollbar-width:thin;scrollbar-color:var(--line) transparent}
:where(.prose)>.kg-code-card{margin-block:1.4em}.kg-code-card{border-radius:10px;background:color-mix(in oklab,var(--page),var(--ink) 4%);overflow:hidden}.kg-code-card>figcaption{margin:0 0 -5px;padding:10px 16px 0;font-weight:450;font-size:13px;color:var(--ink-2);text-align:start}.kg-code-card>pre{margin:0;border-radius:0;background:none}
.ink-key{color:light-dark(#8a4a7d,#cfa0c6)}.ink-text{color:light-dark(#3c7350,#9cc7a6)}.ink-value{color:light-dark(#a05a26,#dda97c)}.ink-name{color:light-dark(#3f5fa8,#9db4e6)}.ink-type{color:light-dark(#2c7480,#8cc3cb)}.ink-mark{color:light-dark(#7a6424,#cdb987)}.ink-quiet{color:var(--ink-3)}.ink-added{color:light-dark(#3c7350,#93c3a0);background:light-dark(rgb(60 115 80/.12),rgb(147 195 160/.15))}.ink-removed{color:light-dark(#a8402f,#e29283);background:light-dark(rgb(168 64 47/.07),rgb(226 146 131/.1))}
hr{margin:2em 0;border:0;border-top:var(--hair) solid var(--line)}
${LETTERS}
body{overflow-x:clip}img,video,iframe,svg{max-width:100%}img,video{height:auto}iframe{width:100%;border:0;border-radius:8px}
:where(.prose)>:is(figure,.kg-card){margin:1.6em 0}
.kg-image-card img{display:block;margin-inline:auto;border-radius:8px}.kg-image-card:not(.kg-width-wide,.kg-width-full) img{width:auto;max-height:78vh}.kg-image-card:is(.kg-width-wide,.kg-width-full) img{width:100%}
@media(min-width:960px){.prose>.kg-width-wide{margin-inline:-80px}.prose>.kg-width-full{margin-inline:calc(var(--long)/2 + 24px - 50vw)}}
table{display:block;margin:1.5em 0;border-spacing:0;font-size:.94em;line-height:1.6;overflow-x:auto;scrollbar-width:thin;scrollbar-color:var(--line) transparent}tbody{display:table;width:100%}td,th{min-width:84px;padding:8px 12px;border-bottom:var(--hair) solid var(--line);text-align:start;vertical-align:top}th{font-weight:600}:is(td,th)>p{margin:0}:is(td,th)>p:dir(rtl){text-align:right}
.prose .kg-callout-card{gap:14px;margin-block:1.3em;padding:13px 18px 13px 16px;border-radius:10px}.kg-callout-emoji{font-size:17px}.kg-callout-text>p{margin:0 0 .6em}.kg-callout-text>p:last-child{margin:0}
.prose .kg-callout-card-blue{background:light-dark(#e9f1f8,#1e2830)}.prose .kg-callout-card-green{background:light-dark(#eaf3ea,#1f2a22)}.prose .kg-callout-card-yellow{background:light-dark(#f9f2dc,#2e2919)}.prose .kg-callout-card-red{background:light-dark(#faebe7,#30211e)}.prose .kg-callout-card-pink{background:light-dark(#f9ebf1,#2e2027)}.prose .kg-callout-card-purple{background:light-dark(#f0ecf8,#27222f)}
.kg-toggle-content>p{margin:0 0 .7em}
.prose .kg-btn{min-width:88px;padding:7px 18px;border-radius:9px;background:var(--ink);color:var(--page);font:550 15px/22px var(--sans);text-align:center}
audio::-webkit-media-controls-enclosure{background:none}.kg-audio-card{font-family:var(--sans)}
.paywall{margin:2.4em 0;padding-top:1.4em;border-top:var(--hair) solid var(--line);font:450 14px/22px var(--sans);color:var(--ink-3);text-align:center}
.notes{margin:3em 0 0;padding-top:1.5em;border-top:var(--hair) solid var(--line);font-size:14px;line-height:1.7;color:var(--ink-2)}sup{line-height:0;font-size:.72em;vertical-align:.42em}sup a{padding:0 .15em;color:var(--accent);text-decoration:none}
caption{display:block;margin-bottom:6px;font:420 13.5px/21px var(--sans);color:var(--ink-3);text-align:center}:is(caption,figcaption) strong{color:var(--ink-2);font-weight:600}.cite a{color:var(--accent);text-decoration:none}.prose .references{font-size:.9em}:target{scroll-margin-top:24px}
nav.pages{display:flex;flex-wrap:wrap;gap:4px 20px;margin-top:12px}ul.posts{margin:28px 0 0;padding:0;list-style:none}ul.posts li{display:flex;gap:16px;justify-content:space-between;padding:8px 0}ul.posts a{text-decoration:none}ul.posts a:hover{text-decoration:underline 1px}ul.laid.laid li{display:block;padding:4px 0}ul.laid ul{margin:4px 0;padding-inline-start:22px;list-style:none}ul.posts time{font:450 13px/28px var(--sans);color:var(--ink-3);white-space:nowrap;font-variant-numeric:tabular-nums}
@media(max-width:860px){main{padding:28px 20px 80px}}@media(max-width:560px){.cover{--most:78vh}}
`;

/** The same in the page itself, before anything of it is drawn. */
export const FITTED = `(${fitted.toString()})()`;

/** Of what is in Han letters, that in these languages is never set in ours. */
const OTHERS = '(?:ja|ko|ar|fa|he|hi|bn|ta|th|zh-(?:hant|tw|hk|mo))';
const [IN_OTHERS, NAMED] = [new RegExp(`^${OTHERS}(?:-|$)`, 'iu'), new RegExp(`\\slang="(?!${OTHERS}[-"])zh[-"]`, 'iu')];
const HAN = /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u;
/** A letter in HTML of a writer's own may stand there as its number. */
const spelled = (html: string) => html.replace(/&#(?:x([\da-f]+)|(\d+))/giu, (said, hex?: string, ten?: string) => {
  const code = hex ? parseInt(hex, 16) : Number(ten);
  return code <= 0x10ffff ? String.fromCodePoint(code) : said;
});
/** Code names ours after its own letters, in every language. */
const isInCode = (html: string) => {
  let deep = 0;
  return html.split(/(<\/?(?:pre|code)\b)/iu).some((piece, index) => {
    if (index % 2) deep = piece[1] === '/' ? Math.max(0, deep - 1) : deep + 1;
    return deep > 0 && HAN.test(piece);
  });
};
/** Whether any of it would be set in the Chinese letters that come with the site, on a computer without its own: a list of them is long, and nobody is to fetch it for nothing. */
const isFitted = (lang: string, font: Look['font'], body: string) => {
  const said = spelled(body);
  return HAN.test(said) && (!IN_OTHERS.test(lang) || font === 'mono' || isInCode(said)) || NAMED.test(body);
};

/** Letters that come as files are only asked for where they are used. Inter is what stands beside any of them. */
const letters = (font: Look['font'], ours: boolean) => (ours ? `<script ${AS_IT_IS}>${FITTED}</script>` : '') + [...new Set(['sans', font])].filter((face) => face !== 'mono').map((face) => `<link rel="stylesheet" href="/faces/face-${face}.css">`).join('');

export const page = (lang: string, { accent, font }: Look, head: string, body: string) => `<!doctype html>
<html lang="${escape(lang)}" dir="${dirOf(lang)}"${isLatin(lang) ? ' data-latin' : ''} data-font="${font}"${accent ? ` data-own style="--own:${escape(accent)}"` : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}${letters(font, isFitted(lang, font, body))}<style>${STYLE}</style></head><body><main>${body}</main></body></html>`;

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
export const FOLLOW = "{const wear=(look)=>{if(/^inkstone:(light|dark)$/.test(look)){name=look;document.documentElement.dataset.theme=look.slice(9)}};wear(name);addEventListener('message',({data})=>{if(data==='inkstone:changed')location.reload();else wear(data)});parent.postMessage('inkstone:ready','*')}";

/** The other sizes of a picture that is kept here, where there are any: `sizes`. One from elsewhere has only itself. */
const smaller = (address: string, origin: string): string => (address.startsWith(`${origin}/media/`) && /\/[a-f0-9]{32}\.(?:webp|png|jpg)$/u.test(address)
  ? ` srcset="${WIDTHS.map((width) => `${escape(address)}?w=${width} ${width}w`).join(', ')}" sizes="(max-width: 760px) 100vw, 760px"` : '');

/** What stands where the text ends for whoever may not read on. A site of one's own has something to press there. */
function restOf(access: Exclude<Access, 'public'>, lang: string): string {
  const paid = access === 'paid';
  if (/^zh-(?:hant|tw|hk|mo)/iu.test(lang)) return `以下內容僅${paid ? '付費' : '註冊'}讀者可讀`;
  if (/^zh/iu.test(lang)) return `以下内容仅${paid ? '付费' : '注册'}读者可读`;
  if (/^ja/iu.test(lang)) return `この先は${paid ? '有料会員' : '登録した方'}のみ読めます`;
  return `The rest is for ${paid ? 'paying readers' : 'readers who sign up'}`;
}
/** For search engines, which take a page that holds something back for a trick if it does not say so. */
const gated = (title: string) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: title, isAccessibleForFree: false, hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.paywall' } }).replace(/</gu, '\\u003c')}</script>`;

export function renderPost(post: Published, lang: string, text: PublishedText, config: Config, look: Look, { draft = false, sizes = false, shape = null, zone, markdown = '' }: { draft?: boolean; sizes?: boolean; shape?: number | null; zone?: string; markdown?: string } = {}): string {
  const hidden = draft || post.noindex || post.visibility === 'unlisted';
  const { access = 'public' } = post;
  const rest = access === 'public' ? '' : `<p class="paywall">${restOf(access, lang)}</p>`;
  const head = [
    `<title>${escape(text.seo.title)}</title>`,
    `<meta name="description" content="${escape(text.seo.description)}">`,
    `<meta name="inkstone-release" content="${escape(post.release)}">`,
    hidden ? '<meta name="robots" content="noindex">' : '',
    `<link rel="canonical" href="${escape(post.canonical || text.url || '')}">`,
    ...Object.entries(post.texts).map(([other, { url }]) => `<link rel="alternate" hreflang="${escape(other)}" href="${escape(url ?? '')}">`),
    markdown && `<link rel="alternate" type="text/markdown" href="${escape(markdown)}">`,
    '<meta property="og:type" content="article">',
    `<meta property="og:title" content="${escape(text.seo.title)}">`,
    `<meta property="og:description" content="${escape(text.seo.description)}">`,
    `<meta property="og:url" content="${escape(text.url ?? '')}">`,
    draft ? `<script ${AS_IT_IS}>${FOLLOW}</script>` : '',
    text.seo.image ? `<meta property="og:image" content="${escape(text.seo.image)}"><meta name="twitter:card" content="summary_large_image">` : '',
    rest && !draft ? gated(text.seo.title) : '',
  ].join('');
  const others = Object.entries(post.texts).filter(([other]) => other !== lang)
    .map(([other, { url }]) => `<a hreflang="${escape(other)}" href="${escape(url ?? '')}">${escape(new Intl.DisplayNames([other], { type: 'language' }).of(other) ?? other)}</a>`).join('');
  // Whoever writes it sees where it stops, and what comes after.
  const html = heldEnds(coloured(withFootnotes(text.html))).replace(PAYWALL_SIGN, () => rest);
  const maths = html.includes('<math') ? '<link rel="stylesheet" href="/faces/face-maths.css">' : '';
  const caption = underCover(post, lang);
  const cover = post.shareImage ? `<figure class="cover"><img${sizes ? smaller(post.shareImage, config.origin) : ''}${shape ? ` style="--shape:${Number(shape.toFixed(4))}"` : ''} src="${escape(post.shareImage)}" alt="${escape(post.shareImageAlt)}">${caption && `<figcaption>${caption}</figcaption>`}</figure>` : '';
  // Who wrote an About and when is no news.
  const meta = `${post.visibility === 'page' ? '' : `${byline(post)}<time datetime="${escape(post.publishedAt)}">${dayIn(post.publishedAt, lang, zone)}</time>`}${others}`;
  return page(lang, look, head + maths, `<article>${cover}<h1>${escape(text.title)}</h1>${meta && `<p class="meta">${meta}</p>`}<div class="prose">${html}${draft ? '' : rest}</div></article>${scriptsFor(html, config.origin)}`);
}

/** Said in figures, for a reader of any language, with the way back. */
export const renderNothing = (settings: SettingsFields, home: string): string =>
  page(settings.languages[0]!, settings, `<title>404 · ${escape(settings.name)}</title><meta name="robots" content="noindex">`, `<h1>404</h1><p class="meta"><a href="${escape(home)}">${escape(settings.name)}</a></p>`);

export function renderList(posts: Published[], settings: SettingsFields, feed: string, zone?: string, index = ''): string {
  const { name, languages } = settings;
  const shown = posts.filter((post) => post.visibility === 'public');
  const link = ({ lang, texts }: Published) => `<a${lang === languages[0] ? '' : ` lang="${escape(lang)}" dir="auto"`} href="${escape(texts[lang]!.url ?? '')}">${escape(texts[lang]!.title)}</a>`;
  const tree = (under: string): string => { const rows = shown.filter((post) => post.under === under).map((post) => `<li>${link(post)}${tree(post.id)}</li>`).join(''); return rows && `<ul>${rows}</ul>`; };
  // One that lies under a post kept out of lists stands at the top.
  const laid = shown.some(({ under }) => under !== undefined) && shown.filter(({ under }) => !shown.some(({ id }) => id === under)).map((post) => `<li>${link(post)}${tree(post.id)}</li>`).join('');
  const rows = laid || shown.sort((a, b) => Number(b.featured) - Number(a.featured) || b.publishedAt.localeCompare(a.publishedAt))
    .map((post) => `<li>${link(post)}<time>${dayIn(post.publishedAt, post.lang, zone)}</time></li>`).join('');
  const pages = posts.filter((post) => post.visibility === 'page').sort((a, b) => a.publishedAt.localeCompare(b.publishedAt)).map(link).join('');
  return page(languages[0]!, settings, `<title>${escape(name)}</title><link rel="alternate" type="application/atom+xml" title="${escape(name)}" href="${escape(feed)}">${index && `<link rel="alternate" type="text/markdown" href="${escape(index)}">`}`, `<h1>${escape(name)}</h1>${pages && `<nav class="pages">${pages}</nav>`}<ul class="posts${laid ? ' laid' : ''}">${rows}</ul>`);
}
