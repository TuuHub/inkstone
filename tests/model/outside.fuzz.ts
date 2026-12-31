// Text from elsewhere, and text from a later version of the app, both put together at random.
// Markup that an import kept is turned into blocks (`withoutMarkup`, outside/text.ts): every word
// somebody could read on the page it came from is still there, in a block or in markup that stayed.
// A text with blocks or marks that this page does not know is read (library.tsx): the text itself
// is left as it was, for whoever knows them.
//
// Not here, as these are dropped today and none is made here: a form's button inside preformatted text; a second
// summary in one fold. How the blocks look (tests/blocks.test.ts), and marks that speak of the whole
// post, which leave the text on purpose (tests/outside.test.ts).
import { JSDOM } from 'jsdom';
import * as Y from 'yjs';

const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { window } = new JSDOM('');
Object.assign(globalThis, { window, document: window.document, localStorage: { getItem: () => null, setItem: () => undefined }, navigator: window.navigator, DOMParser: window.DOMParser, Node: window.Node });
const { makeReader } = await import(`${root}/src/client/library.tsx`) as typeof import('../../src/client/library.tsx');
const { withoutMarkup } = await import(`${root}/src/client/outside/text.ts`) as typeof import('../../src/client/outside/text.ts');
const { Node: ProseMirrorNode } = await import('@tiptap/pm/model');

let seed = Number(process.env.SEED ?? 1) * 7919;
const next = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) % n;
const pick = <T>(of: readonly T[]): T => of[next(of.length)]!;

const broke = new Map<string, string>();
const note = (rule: string, said: string) => { if (!broke.has(rule)) broke.set(rule, said); };
const reader = makeReader({ songSources: [], directives: {}, code: {}, previews: false });
const host = reader.hostOf([]);

// --- Markup that was kept ------------------------------------------------------------

let words = 0;
const word = () => `w${words += 1}q`;
const BOXES = ['div', 'p', 'section', 'span', 'blockquote', 'ul', 'li', 'em', 'a', 'center', 'article', 'figure', 'figcaption', 'h2', 'font', 'marquee', 'x-card', 'label', 'small', 'table', 'tr', 'td', 'pre', 'code', 'details'];
const markup = (deep: number): string => Array.from({ length: 1 + next(3) }, () => {
  if (!deep || !next(3)) return pick([word(), ` ${word()} `, '<br>', '<br><br>', '<hr>', `<img src="https://a.example/1.png">`, '<!-- -->', ' ', `<svg><text>${word()}</text></svg>`]);
  const tag = pick(BOXES);
  return `<${tag}>${markup(deep - 1)}${next(6) ? `</${tag}>` : ''}`;
}).join('');

let turned = 0;
for (let run = 0; run < 1500; run += 1) {
  // Some are one thing that no block holds.
  const html = next(10) ? markup(4) : `<svg viewBox="0 0 1 1"><text>${word()}</text></svg>`;
  // What a browser makes of it is what there is to read.
  const read = new window.DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html').body.textContent!;
  // Beside one that can be turned, so that the text is made anew.
  const doc = ProseMirrorNode.fromJSON(reader.schema, { type: 'doc', content: [html, '<p>too</p>'].map((one) => ({ type: 'htmlBlock', attrs: { html: one } })) });
  let made;
  try { made = withoutMarkup(doc, reader.schema, host.grammar); } catch (error) { note('all-of-it-can-be-turned', `${String(error)} of ${html}`); continue; }
  if (!made) continue;
  turned += 1;
  const kept = JSON.stringify(made.toJSON());
  for (const one of read.match(/w\d+q/gu) ?? []) if (!kept.includes(one)) note('no-word-is-dropped', `${one} of ${html} became ${kept}`);
}

// --- Text of a later version ----------------------------------------------------------

function text(value: string, unknown: boolean): Y.XmlText {
  const made = new Y.XmlText();
  made.insert(0, value, unknown ? { glow: {} } : next(3) ? {} : { bold: {} });
  return made;
}
function block(deep: number): Y.XmlElement {
  const name = deep && !next(3) ? 'blockquote' : pick(['paragraph', 'paragraph', 'heading', 'hologram']);
  const made = new Y.XmlElement(name);
  if (name === 'heading') made.setAttribute('level', 2 as never);
  made.insert(0, name === 'blockquote' ? [block(deep - 1), block(deep - 1)] : [text(word(), !next(5))]);
  return made;
}

let odd = 0;
for (let run = 0; run < 1500; run += 1) {
  const doc = new Y.Doc();
  doc.getXmlFragment('default').push(Array.from({ length: 1 + next(3) }, () => block(2)));
  const was = doc.getXmlFragment('default').toString();
  if (/hologram|glow/u.test(was)) odd += 1;
  for (const way of [reader.read, reader.asMarkdown]) {
    way(doc);
    if (doc.getXmlFragment('default').toString() !== was) note('reading-changes-nothing', `${was} became ${doc.getXmlFragment('default').toString()}`);
  }
}

const { waitsAt } = await import(`${root}/packages/import/src/bring.ts`) as typeof import('../../packages/import/src/bring.ts');
for (const address of ['../one.png', '//site.example/image', 'https://site.example/image', 'file:///one.png', 'mailto:name@example.org']) {
  const image = window.document.createElement('img');
  image.setAttribute('data-src', address);
  const web = ['http:', 'https:'].includes(new URL(address, 'https://site.example').protocol);
  if (waitsAt(image) !== (web ? address : null)) note('lazy-images-use-web-addresses', address);
}

const { withFootnotes } = await import(`${root}/packages/text/src/footnotes.ts`) as typeof import('../../packages/text/src/footnotes.ts');
for (const name of ['pre', 'code']) for (const end of ['', `</${name}>`]) {
  const example = `<${name} class="sample">[^1]${end}`;
  const html = withFootnotes(`<p>[^1]: Rain</p>[^1]${example}`);
  if (!html.includes(example)) note('code-keeps-footnote-marks', example);
}

// The table of contents is rendered as HTML. Only bare emphasis and code may survive.
const { contentsOf } = await import(`${root}/packages/theme/src/text.ts`) as typeof import('../../packages/theme/src/text.ts');
for (const name of ['em', 'code', ...BOXES]) {
  const [item] = contentsOf(`<h2 id="one"><${name} class="old">Title</${name}></h2>`);
  const shown = JSDOM.fragment(item!.words);
  if (shown.textContent !== 'Title' || [...shown.querySelectorAll('*')].some((tag) => tag.attributes.length || !['em', 'code'].includes(tag.localName))) note('contents-keep-only-words-and-emphasis', name);
}

console.log(`${turned} pieces of markup turned, ${odd} texts of a later version read; ${broke.size} rules broken`);
for (const [rule, said] of broke) console.log(`${rule}: ${said.slice(0, 900)}`);
process.exit(broke.size || !turned || !odd ? 1 : 0);
