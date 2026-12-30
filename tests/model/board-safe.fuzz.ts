// What a board says is drawn in the app itself, beside everything somebody may do there. Boards
// put together at random, out of what has broken such things before, are read (`boardFrom`),
// drawn (`partHtml`) and taken in as a browser does: nothing in them runs, leads away, fetches
// from elsewhere or gets out of its attribute, and what was read is read again as the same.
// The same for pictures given as SVG (`fromSvg`), all of which has to be a board, and none of
// which holds up whoever takes it apart, however its copies and its styles are put together.
// And what a browser says it drew of a board (`drawnFrom`), which stands in the page readers get:
// put together at random, what is let in runs nothing, leads nowhere but where a link may, and ends
// where it began, so that the page after it is still the page's.
//
// Not here: an `html` item, which runs in a frame of its own (tests/browser/board.browser.ts).
import { parseFragment } from 'parse5';

const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { boardCode, BoardError, boardFrom, PARTS, TONES } = await import(`${root}/packages/board/src/board.ts`) as typeof import('#board/board.ts');
// As the app and the page of a reader have it: held to what a block may put on a page.
await import(`${root}/packages/core/src/shared/board.ts`);
const { partHtml } = await import(`${root}/packages/board/src/parts.ts`) as typeof import('#board/parts.ts');
const { drawnFrom } = await import(`${root}/packages/board/src/drawn.ts`) as typeof import('#board/drawn.ts');
const { pieces } = await import(`${root}/packages/board/src/place/svg.ts`) as typeof import('#board/place/svg.ts');

let seed = Number(process.env.SEED ?? 1) * 7919;
const next = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) % n;
const pick = <T>(of: readonly T[]): T => of[next(of.length)]!;

const BAD = [
  '<script>ran()</script>', '<img src=x onerror=ran()>', '"><svg onload=ran()>', "' onmouseover='ran()", '" style="background:url(https://evil.test/a)"', '</style><script>ran()</script>', 'javascript:ran()', '<a href="javascript:ran()">x</a>',
  '&lt;script&gt;', '&#60;script&#62;', '\u2028<b>', '<!--', '-->', '<![CDATA[', ']]>', '{title}', '{body}', '$&', '$1', '\\', '<iframe srcdoc="<script>ran()</script>">', '<form action=https://evil.test><button>', '\0', 'url(https://evil.test/a.png)', 'expression(ran())',
];
const PLAIN = ['one', '中文', '[x] done', 'a | b | c', '—', '12: 40%', '@1 thing', 'js', 'radar: x', '---', '3/5', 'https://example.com/a.png', '/files/a.png', '$x^2$', '\\frac{a}{b}', ''];
const word = () => (next(2) ? pick(BAD) : pick(PLAIN));
const words = () => Array.from({ length: next(5) }, () => Array.from({ length: 1 + next(3) }, word).join(pick(['', ' ', ': ', ' | ']))).join('\n');
const colour = () => next(3) ? pick(['#fff', 'red', 'none', 'rgb(1 2 3 / 0.5)', 'linear-gradient(90deg, #fff, #000)']) : pick(['var(--blue)', 'url(#a)', 'url(https://evil.test/a)', 'red;background:url(https://evil.test/a)', 'red"onclick="ran()', 'expression(ran())', '</style>', ...BAD]);
const number = () => pick([0, 1, 2.5, 40, -1, 1e9, NaN, '3', '1;x:url(https://evil.test)', null, '"><script>ran()</script>']);
const LOOKS = { fill: colour, stroke: colour, color: colour, strokeWidth: number, radius: number, opacity: number, rotate: number, fontSize: number, fontWeight: number, strokeDash: () => pick(['6 4', '1', 'x', '1"', '1;fill:url(https://evil.test)']), shadow: () => pick(['0 4 16 #000', '0 0 0 url(https://evil.test)', '1 1 1 red;x:y']), font: () => pick(['serif', 'mono', 'x"', 'url(x)']), align: () => pick(['left', 'center', 'x;y']), group: word, wrap: () => pick([true, false, 'x']), d: () => pick(['M0 0L1 1Z', 'M0 0"onload="ran()', 'x']), view: () => pick([[10, 10], ['"', 1], [0, 0]]) };
const parts = { own: { html: BAD.join('') + '<h3>{title}</h3><p style="background:url({body})">{body}</p>' } };
const item = (id: string) => ({
  id, kind: pick([...PARTS, 'own']), x: 0, y: 0, ...(next(8) ? {} : { w: number(), h: number() }), text: words(), ...(next(2) ? { tone: next(9) ? pick(TONES) : word() } : {}),
  ...Object.fromEntries(Object.entries(LOOKS).filter(() => !next(14)).map(([name, made]) => [name, made()])),
});

const broke = new Map<string, string>();
const note = (rule: string, said: string) => { if (!broke.has(rule)) broke.set(rule, said); };
interface Tag { tagName?: string; attrs?: { name: string; value: string }[]; childNodes?: Tag[] }
const TAGS = /^(?:script|iframe|object|embed|link|meta|base|form|style|frame|frameset|applet|audio|video|template|button|input|foreignobject|animate|set)$/u;
/** In what a browser makes of it: the same text can be nothing in one place and a tag in the next. */
function look(node: Tag, said: string): void {
  const tag = node.tagName?.toLowerCase();
  // What draws charts puts the rule for its own pointer in with them.
  const isChart = tag === 'style' && said.includes('"kind":"chart"') && !/ran|evil/u.test(JSON.stringify(node.childNodes?.map((one) => (one as { value?: string }).value)));
  if (tag && TAGS.test(tag) && !isChart) note('nothing-runs', `<${tag}> of ${said}`);
  for (const { name, value } of node.attrs ?? []) {
    if (/^on/iu.test(name)) note('nothing-runs', `${name} of ${said}`);
    if (/^(?:href|xlink:href|action|formaction|srcdoc|ping|background|poster)$/iu.test(name) && !value.startsWith('#')) note('nothing-leads-away', `${name}=${value} of ${said}`);
    // A picture may be asked for over https, by the kind that is there for that.
    if (name === 'src' && (!/^(?:https:\/\/|\/(?![/\\]))/u.test(value) || !said.includes('"image"'))) note('nothing-leads-away', `src=${value} of ${said}`);
    if (name === 'style' && /url\((?!#)|expression|@import|javascript:/iu.test(value)) note('nothing-is-fetched', `${value} of ${said}`);
    if (/^(?:fill|stroke|filter|mask|clip-path)$/iu.test(name) && /url\((?!#)/iu.test(value)) note('nothing-is-fetched', `${name}=${value} of ${said}`);
  }
  for (const child of node.childNodes ?? []) look(child, said);
}

let [read, refused] = [0, 0];
for (let run = 0; run < 12_000; run += 1) {
  const said = JSON.stringify({ board: 1, parts, items: [item('a')] });
  let board;
  try { board = boardFrom(said); } catch (error) { if (!(error instanceof BoardError)) note('it-is-refused-in-words', `${String(error)} of ${said}`); refused += 1; continue; }
  read += 1;
  const code = boardCode(board);
  if (code.includes('<')) note('the-code-ends-no-tag', code);
  if (boardCode(boardFrom(code)) !== code) note('it-is-read-as-the-same', said);
  try { look(parseFragment(partHtml(board.items[0] as never, board.parts)) as Tag, JSON.stringify(board.items[0])); } catch (error) { note('all-of-it-is-drawn', `${String(error)} of ${said}`); }
}

const attribute = () => pick(['fill', 'stroke', 'style', 'transform', 'd', 'x', 'width', 'height', 'opacity', 'id', 'href', 'onload', 'font-size', 'class', 'points']);
const shape = (deep: number): string => { const tag = pick(['rect', 'circle', 'path', 'text', 'g', 'use', 'line', 'polygon', 'image', 'script', 'foreignObject', 'style', 'linearGradient', 'a']); return `<${tag} ${Array.from({ length: next(5) }, () => `${attribute()}="${pick([colour(), String(number()), 'M0 0L9 9', 'scale(2)', 'translate(1,2) rotate(9)', '10', '#a'])}"`).join(' ')}>${deep && next(2) ? shape(deep - 1) : word()}</${tag}>`; };
let taken = 0;
for (let run = 0; run < 4000; run += 1) {
  const svg = `<svg viewBox="0 0 100 100">${Array.from({ length: 1 + next(4) }, () => shape(2)).join('')}</svg>`;
  let items: unknown[];
  try { ({ items } = pieces(svg, { y: 0, taken: new Set() })); } catch { continue; }
  if (!Array.isArray(items)) { note('a-picture-is-a-board', `no items of ${svg}`); break; }
  taken += 1;
  try {
    for (const one of boardFrom(JSON.stringify({ board: 1, items })).items) if (one.kind !== 'line') look(parseFragment(partHtml(one as never)) as Tag, JSON.stringify(one));
  } catch (error) { note('a-picture-is-a-board', `${String(error)} of ${svg}`); }
}

/** Groups that draw one another again, and themselves, and long runs that nothing closes. */
const copies = () => Array.from({ length: 20 + next(6) }, (_, at) => `<g id="c${at}">${at ? Array.from({ length: 2 }, () => `<use href="#c${next(8) ? at - 1 : next(at + 1)}"/>`).join('') : '<rect width="1" height="1"/>'}</g>`).join('');
const run_ = () => pick(['a', 'a(', '/*', ' ', '1 ', 'url(#a ', '{', '<tspan>a</tspan>', '<g>', '<a>']).repeat(20_000 + next(20_000));
const long = () => { const said = run_(); if (/^<[ga]>/u.test(said)) return said; return pick([`<style>${said}</style>`, `<rect width="9" height="9" transform="${said}" fill="${said}"/>`, `<g stroke="red" stroke-dasharray="${said}">${'<rect width="9" height="9"/>'.repeat(1500)}</g>`, `<text>${said}</text>`]); };
for (let run = 0; run < 24; run += 1) {
  const svg = `<svg viewBox="0 0 100 100">${run % 2 ? copies() : long()}<rect width="9" height="9"/></svg>`;
  const began = performance.now();
  // Refused is as good, if it is soon and said in words.
  try { pieces(svg, { y: 0, taken: new Set() }); } catch (error) { if (!(error instanceof BoardError)) note('it-is-refused-in-words', `${String(error)} of ${svg}`); }
  const took = performance.now() - began;
  if (took > 5000) { note('a-picture-holds-nothing-up', `${Math.round(took)} ms for ${svg}`); break; }
}

const OPENS = ['div', 'svg', 'g', 'foreignObject', 'p', 'table', 'td', 'math', 'mi', 'annotation-xml', 'b', 'a', 'select', 'title', 'textarea', 'style', 'noscript', 'template', 'desc', 'h3', 'li', 'svg:script'];
const tree = (deep: number): string => {
  if (!deep || !next(4)) return word();
  const tag = pick(OPENS);
  const said = Array.from({ length: next(3) }, () => ` ${pick(['class', 'href', 'xlink:href', 'src', 'style', 'onclick', 'ONLOAD', 'srcdoc', 'data-runs', 'formaction'])}=${pick(['"', "'"])}${pick([...BAD, ' java\nscript:ran()', 'data:text/html,<script>ran()</script>', 'https://example.com', '#a'])}"`).join('');
  return `<${tag}${said}>${Array.from({ length: next(3) }, () => tree(deep - 1)).join('')}${next(6) ? `</${tag}>` : ''}`;
};
let letIn = 0;
for (let run = 0; run < 40_000; run += 1) {
  const said = next(6) ? `<div>${tree(4)}${tree(3)}</div>` : `<div>${pick(PLAIN)}</div>${pick(BAD)}`;
  const drawn = drawnFrom({ html: said, all: { x: 0, y: 0, width: 1, height: 1 } });
  if (!drawn) continue;
  letIn += 1;
  const [box, after, more] = (parseFragment(`<div class="inkboard">${drawn.html}</div><script>after()</script>`) as Tag).childNodes!;
  if (more || after?.tagName !== 'script' || box?.childNodes?.length !== 1 || box.childNodes[0]!.tagName !== 'div') note('a-drawing-ends-where-it-began', said);
  const through = (node: Tag) => {
    if (node.tagName && /^(?:script|iframe|object|embed|link|meta|base|form|style|template|set|animate)$/iu.test(node.tagName)) note('nothing-in-a-drawing-runs', `<${node.tagName}> of ${said}`);
    for (const { name, value } of node.attrs ?? []) {
      if (/^on|^srcdoc$/iu.test(name)) note('nothing-in-a-drawing-runs', `${name} of ${said}`);
      // As an address is read: without what cannot be seen in it.
      if (/^(?:href|src|formaction)$/iu.test(name) && /^(?:javascript|data:text|vbscript)/iu.test(value.replace(/[\0- ]/gu, ''))) note('nothing-in-a-drawing-runs', `${name}=${value} of ${said}`);
    }
    for (const child of node.childNodes ?? []) through(child);
  };
  through(box!);
}

console.log(`${letIn} drawings let in; ${read} boards read and drawn, ${refused} refused, ${taken} pictures taken apart; ${broke.size} rules broken`);
for (const [rule, said] of broke) console.log(`${rule}: ${said.slice(0, 900)}`);
process.exit(broke.size || !read || !taken || !letIn ? 1 : 0);
