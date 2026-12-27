// What a text holds that somebody else wrote is put on the page of whoever writes in it, which
// holds their session. An editor is opened in a page (jsdom, which reads HTML as browsers do)
// on texts put together at random: HTML as it came in, formulas, blocks that a stranger defined
// with words a stranger filled in, and blocks that a site answers for with markup or with an
// address. Everything that is put there as markup, and all there is at the end, is looked at:
// nothing runs, and a frame that may run anything is a page of somebody else's.
// Bounds: 400 texts of up to four blocks each, from a list of what has broken such things before.
//
// Not here: what runs inside a frame, which the browser keeps apart, and how a browser that is
// not jsdom reads the same markup (tests/browser). Styles are not looked at (tests/safe.test.ts).
import { JSDOM } from 'jsdom';

const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const HOME = 'https://ink.example';
const { window } = new JSDOM('<!doctype html><main></main>', { url: `${HOME}/write`, pretendToBeVisual: true });
const sizes = class { observe() { /* none */ } unobserve() { /* none */ } disconnect() { /* none */ } };
class Sheet { replaceSync() { /* none */ } }
Object.assign(window, { ResizeObserver: sizes, IntersectionObserver: sizes, CSSStyleSheet: Sheet, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });
Object.defineProperty(window.document, 'adoptedStyleSheets', { writable: true, value: [] });
const own = ['window', 'navigator', 'location', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'Event', 'CustomEvent', 'EventTarget', 'CSSStyleSheet'];
for (const name of new Set([...Object.getOwnPropertyNames(window), ...own])) {
  if (own.includes(name) || !(name in globalThis)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: (window as unknown as Record<string, unknown>)[name] });
}

let seed = Number(process.env.SEED ?? 1) * 7919;
const next = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) % n;
const pick = <T>(of: readonly T[]): T => of[next(of.length)]!;

const broke = new Map<string, string>();
const note = (rule: string, said: string) => { if (!broke.has(rule)) broke.set(rule, said); };
const isElse = (address: string | null) => { const url = URL.parse(address ?? ''); return Boolean(url) && /^https?:$/u.test(url!.protocol) && url!.origin !== HOME; };
/** The page a frame for markup starts from. */
const EMPTY = '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';
let framesRun = 0;
let framesStill = 0;

function element(one: Element, said: () => string): void {
  const tag = one.localName;
  if (/^(?:script|object|embed|base|meta|frame|applet)$/u.test(tag)) note('nothing-runs-in-the-app', `<${tag}> of ${said()}`);
  for (const { name, value } of one.attributes) {
    if (/^on/iu.test(name)) note('nothing-runs-in-the-app', `${name}=${value} of ${said()}`);
    if (/^(?:href|xlink:href|src|action|formaction|data)$/iu.test(name) && /^javascript:/iu.test(value.replace(/[\u0000-\u0020]+/gu, ''))) note('nothing-runs-in-the-app', `${name}=${value} of ${said()}`);
  }
  if (tag !== 'iframe') return;
  const [sandbox, src, inside] = [one.getAttribute('sandbox'), one.getAttribute('src'), one.getAttribute('srcdoc')];
  if (inside !== null && inside !== EMPTY) note('a-frame-is-shut-in', `srcdoc=${inside} of ${said()}`);
  if (sandbox === null) note('a-frame-is-shut-in', `no sandbox on ${one.outerHTML} of ${said()}`);
  if (src !== null && !isElse(src)) note('a-frame-is-shut-in', `src=${src} of ${said()}`);
  if (sandbox?.includes('allow-scripts')) { if (!isElse(src) && one.getAttribute('data-kind') !== 'frame') note('a-frame-is-shut-in', `scripts in ${one.outerHTML} of ${said()}`); else framesRun += 1; } else framesStill += 1;
}
/** With all that is in it, also behind the borders that no style crosses. */
function look(node: Element, said: () => string): void {
  element(node, said);
  for (const one of node.shadowRoot?.children ?? []) look(one, said);
  for (const one of node.children) look(one, said);
}

let now = '';
// Also what is only read into a box that is in no page: a picture there is fetched, and says so to a script.
const setter = Object.getOwnPropertyDescriptor(window.Element.prototype, 'innerHTML')!;
Object.defineProperty(window.Element.prototype, 'innerHTML', {
  ...setter,
  set(this: Element, html: string) {
    setter.set!.call(this, html);
    if (this.ownerDocument === window.document && this.localName !== 'template') for (const one of this.children) look(one, () => now);
  },
});

const { Editor } = await import(`${root}/node_modules/@tiptap/core`) as typeof import('@tiptap/core');
const { EditorContent } = await import('@tiptap/react');
const { createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { flushSync } = await import('react-dom');
const { default: Document } = await import('@tiptap/extension-document');
const { default: Paragraph } = await import('@tiptap/extension-paragraph');
const { default: Text } = await import('@tiptap/extension-text');
const { default: Blockquote } = await import('@tiptap/extension-blockquote');
const { default: CodeBlock } = await import('@tiptap/extension-code-block');
const { HtmlBlock } = await import(`${root}/src/client/editor/HtmlBlock.tsx`) as typeof import('../../src/client/editor/HtmlBlock.tsx');
const { Pieces } = await import(`${root}/src/client/editor/Pieces.ts`) as typeof import('../../src/client/editor/Pieces.ts');
const { Maths, Equation, mathsHere } = await import(`${root}/src/client/editor/maths.ts`) as typeof import('../../src/client/editor/maths.ts');
const { api } = await import(`${root}/src/client/api.ts`) as typeof import('../../src/client/api.ts');
const { readAnswer } = await import(`${root}/packages/core/src/server/preview.ts`) as typeof import('#core/server/preview.ts');
const { blocksOf } = await import(`${root}/packages/core/src/shared/blocks/draw.ts`) as typeof import('#core/shared/blocks/draw.ts');
const { BLOCK_CHECKS, NEW_BLOCK } = await import(`${root}/packages/core/src/shared/blocks/define.ts`) as typeof import('#core/shared/blocks/define.ts');
const { Texts } = await import(`${root}/packages/core/src/server/text.ts`) as typeof import('#core/server/text.ts');

const BAD = [
  '<img src=x onerror=ran()>', '<script>ran()</script>', '<svg onload=ran()>', '<a href="javascript:ran()">x</a>', '<a href=" jAva&#x09;script:ran()">y</a>', '<form action="javascript:ran()"><button formaction="javascript:ran()">b</button></form>',
  '<iframe src="javascript:ran()"></iframe>', `<iframe src="${HOME}/api"></iframe>`, '<iframe src="/write"></iframe>', '<iframe srcdoc="<script>ran()</script>"></iframe>', '<iframe src="https://www.youtube.com/embed/a" srcdoc="<script>ran()</script>" sandbox="allow-scripts"></iframe>',
  '<iframe src="https://other.test/a"></iframe>', '<iframe src="data:text/html,<script>ran()</script>"></iframe>', '<object data="javascript:ran()"></object>', '<embed src="javascript:ran()">', '<base href="https://other.test/">', '<meta http-equiv="refresh" content="0;url=javascript:ran()">',
  '<svg><a xlink:href="javascript:ran()"><text>t</text></a></svg>', '<svg><style><img src=x onerror=ran()></style></svg>', '<math><mtext><table><mglyph><style><img src=x onerror=ran()>', '<noscript><p title="</noscript><img src=x onerror=ran()>">', '<template><img src=x onerror=ran()></template>',
  '<svg><animate onbegin=ran() attributeName=x dur=1s>', '<style>@import url(https://other.test/a.css);</style>', '<textarea></textarea><img src=x onerror=ran()>', '"><img src=x onerror=ran()>', "' onfocus=ran() autofocus '", '</div></div></div><img src=x onerror=ran()>', '<!--<img src=x onerror=ran()>-->', '<video><source onerror=ran() src=x></video>',
];
const PLAIN = ['one', '中文', '**b**', 'a: b', '<b>bold</b>', '<p>x</p>', '<svg>', '</svg>', '<table>', '<a title="', '">', '<', '&lt;', '\uE000content', ''];
const word = () => (next(3) ? pick(BAD) : pick(PLAIN));
const words = (most = 3) => Array.from({ length: 1 + next(most) }, word).join(pick(['', ' ']));
const TEX = ['x^2', '\\frac{a}{b}', '<img src=x onerror=ran()>', '\\text{<img src=x onerror=ran()>}', '\\href{javascript:ran()}{x}', '\\url{javascript:ran()}', '\\includegraphics{https://other.test/a.png}', '\\class{x}{y}', '\\id{x}{y}', '\\data{onload=ran()}{y}', '\\style{x}{y}', '\\color{"><img src=x onerror=ran()>}{x}', '\\unknown{<script>ran()</script>}', '</annotation></semantics></math><img src=x onerror=ran()>', '\\def\\a{<img onerror=ran() src=x>}\\a', '\\label{"><img src=x onerror=ran()>}', ''];
const tex = () => (next(4) ? pick(TEX) : pick(TEX) + word());

const TEMPLATES = ['<p>{{a}}</p>', '<a href="{{a}}">{{b}}</a>', '<img src="{{a}}" alt="{{b}}">', '<p title="{{a}}" style="{{b}}">x</p>', '<{{a}}>', '{{a}}<script>{{b}}</script>', '<svg><g>{{content}}</g></svg>', '<table><tr><td>{{content}}</td></tr></table>', '<p title="{{content}}">{{content}}</p>', '{{content}}', '<a {{a}}="x">y</a>', '<iframe src="{{a}}"></iframe>', '<b {{a}}>{{b}}</b>'];
const FRAMES = [`${HOME}/embed/{a}`, 'https://other.test/embed/{a}', 'https://{a}/x', 'https://other.test/{a}?q={b}'];
/** A block as a stranger may hand one over: only what passes the same checks as a real one. */
function defined(name: string, form: 'mark' | 'quote') {
  const said = () => Array.from({ length: 1 + next(3) }, () => (next(3) ? pick(TEMPLATES) : word())).join('');
  const block = { ...NEW_BLOCK, name, form, label: next(2) ? word().slice(0, 80) : '', fields: ['a', 'b'].map((key) => ({ key, label: key, type: 'text' as const })), template: said(), plain: next(4) ? '' : said(), css: next(2) ? '' : `& { color: red } </style>${word()}`, frame: form === 'mark' && !next(4) ? pick(FRAMES) : '' };
  return Object.entries(BLOCK_CHECKS).every(([part, check]) => check(block[part as keyof typeof block])) ? block : { ...block, template: '<p>{{a}}</p>', label: '', frame: '' };
}

const ADDRESSES = ['https://other.test/{theme}', `${HOME}/{theme}`, `${HOME.toUpperCase()}/x`, 'http://other.test/a', 'javascript:ran()', 'javascript://x/%0aran()', 'data:text/html,<script>ran()</script>', `blob:${HOME}/1`, '//ink.example/x', '/write', '{theme}:ran()'];
const answer = () => (next(2) ? { frame: pick(ADDRESSES), ...(next(2) ? { height: 40 } : {}) } : { html: words(4), ...(next(5) ? {} : { problem: word() }) });
api.piece = async () => { const said = readAnswer(answer()); if (!said) throw new Error('no answer'); return said; };

const texts = new Texts([]);
const main = window.document.querySelector('main')!;
let blocks = blocksOf([], { directives: {}, code: {} });
const host = () => ({ blocks, grammar: blocks.grammar, code: blocks.code, songSources: [], markup: texts.markup, previews: true, named: new Set<string>(), draws: new Set<string>() });
const react = createRoot(main);
await mathsHere();

const text = (words: string) => (words ? { content: [{ type: 'text', text: words }] } : {});
const html = () => ({ type: 'htmlBlock', attrs: { html: words(4) } });
const quoted = (value: string) => `"${value.replace(/["\\\n\]]/gu, '')}"`;
const node = () => pick([
  html,
  html,
  () => ({ type: 'paragraph', content: [{ type: 'math', attrs: { tex: tex() } }] }),
  () => ({ type: 'equation', attrs: { tex: tex(), label: next(2) ? 'eq:a' : word() } }),
  () => ({ type: 'paragraph', ...text(`[!card a=${quoted(word())} b=${quoted(word())}]`) }),
  () => ({ type: 'paragraph', ...text(`[!card a=${pick(['api', 'x', 'other.test', '..'])}]`) }),
  () => ({ type: 'blockquote', content: [{ type: 'paragraph', ...text(`[!note] ${word()}`) }, ...Array.from({ length: next(3) }, () => pick([html, () => ({ type: 'paragraph', ...text(word()) })])())] }),
  () => ({ type: 'paragraph', ...text(`[!widget a=${quoted(String(next(1000)))}]`) }),
])();

let cases = 0;
for (; cases < 400; cases += 1) {
  blocks = blocksOf([defined('card', 'mark'), defined('note', 'quote')], { directives: { widget: { kind: 'block', attributes: { a: {} }, label: 'Widget', words: [], about: '' } }, code: {} });
  const content = { type: 'doc', content: [...Array.from({ length: 1 + next(4) }, node), { type: 'paragraph' }] };
  now = `${JSON.stringify(content)} with ${JSON.stringify([...blocks.all.values()].filter(({ name }) => name === 'card' || name === 'note'))}`;
  const editor = new Editor({ extensions: [Document, Paragraph, Text, Blockquote, CodeBlock, HtmlBlock, Maths, Equation, Pieces.configure({ lang: 'en', host })], content });
  flushSync(() => react.render(createElement(EditorContent, { editor })));
  // What is asked of the site, and what a frame does once it is there.
  await new Promise((done) => setTimeout(done, 4));
  look(main, () => now);
  flushSync(() => react.render(null));
  editor.destroy();
}

console.log(`${cases} texts opened, ${framesRun} frames that may run something and ${framesStill} that may not; ${broke.size} rules broken`);
for (const [rule, said] of broke) console.log(`${rule}: ${said.slice(0, 900)}`);
process.exit(broke.size || !framesRun || !framesStill ? 1 : 0);
