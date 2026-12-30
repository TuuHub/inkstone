// A widget is open on the screen while others write in its text, on `widgetPlace` itself, with
// an editor that hears of them as the app's does. They write above it, name it anew, have it made
// anew, write another over it in one step, take it out, move it, and put in others, also one of
// what it is called. What it is put back into is that widget, wherever it is by now, or none,
// also where a copy of it stood in the text all along.
// Bounds: every three such things, heard of one by one or all at once, with that copy and without.
//
// Not here: the screen itself (tests/browser/hand.browser.ts), and what is put back
// (hand-merge.exhaust.ts).
import { JSDOM } from 'jsdom';

const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { window } = new JSDOM('<!doctype html><main></main>', { url: 'https://ink.example/write', pretendToBeVisual: true });
for (const name of new Set([...Object.getOwnPropertyNames(window), 'window', 'navigator'])) {
  if (name === 'window' || name === 'navigator' || !(name in globalThis)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: (window as unknown as Record<string, unknown>)[name] });
}
const { Editor } = await import('@tiptap/core');
const Y = await import('yjs');
const { default: Document } = await import('@tiptap/extension-document');
const { default: Paragraph } = await import('@tiptap/extension-paragraph');
const { default: Text } = await import('@tiptap/extension-text');
const { default: Collaboration } = await import('@tiptap/extension-collaboration');
const { WidgetNode } = await import(`${root}/packages/core/src/shared/text/widgets.ts`) as typeof import('#core/shared/text/widgets.ts');
const { widgetPlace } = await import(`${root}/src/client/editor/widget-place.ts`) as typeof import('../../src/client/editor/widget-place.ts');

const name = (digit: string) => `${digit.repeat(32)}.html`;
const [OPENED, ANEW, OTHER] = [name('a'), name('b'), name('c')];

type Attributes = Record<string, string>;
type Element = InstanceType<typeof Y.XmlElement<Attributes>>;
function widget(src: string, title: string): Element {
  const element = new Y.XmlElement('widget');
  element.setAttribute('src', `/media/${src}`);
  element.setAttribute('title', title);
  return element;
}
function paragraph(words: string): Element {
  const element = new Y.XmlElement('paragraph');
  element.insert(0, [new Y.XmlText(words)]);
  return element;
}

/** The one that was opened, as they have it. `itself`: what stands for it in the text is still its own. */
interface Theirs { doc: InstanceType<typeof Y.Doc>; it: Element | null; itself: boolean; anew: boolean; renamed: boolean; twins: boolean }
const children = (of: Theirs) => of.doc.getXmlFragment('default');
const where = (of: Theirs) => children(of).toArray().indexOf(of.it!);

const ACTS: Record<string, (they: Theirs) => void> = {
  write: (they) => children(they).insert(0, [paragraph('above')]),
  rename: (they) => { if (they.it) { they.it.setAttribute('title', 'Named anew'); they.renamed = true; } },
  remake: (they) => { if (they.it) { they.it.setAttribute('src', `/media/${ANEW}`); they.anew = true; } },
  // Another over it in one step, which leaves what stood for the one to the other.
  over: (they) => {
    if (!they.it) return;
    they.it.setAttribute('src', `/media/${OTHER}`);
    they.it.setAttribute('title', 'Another');
    they.it = null;
  },
  remove: (they) => { if (they.it) { children(they).delete(where(they)); they.it = null; } },
  move: (they) => {
    if (!they.it) return;
    const [src, title] = [String(they.it.getAttribute('src')), String(they.it.getAttribute('title'))];
    children(they).delete(where(they));
    they.it = widget(src.split('/').at(-1)!, title);
    children(they).push([they.it]);
    they.itself = false;
  },
  before: (they) => children(they).insert(1, [widget(OTHER, 'Another')]),
  after: (they) => children(they).push([widget(OTHER, 'Another')]),
  twin: (they) => { children(they).insert(1, [widget(OTHER, 'Clock')]); they.twins = true; },
};

const broke = new Map<string, string>();
const note = (rule: string, how: string) => { if (!broke.has(rule)) broke.set(rule, how); };
function go(acts: string[], atOnce: boolean, copied: boolean): void {
  const [mine, theirs] = [new Y.Doc(), new Y.Doc()];
  [mine.clientID, theirs.clientID] = [1, 2];
  const it = widget(OPENED, 'Clock');
  theirs.getXmlFragment('default').push([paragraph('first'), it, paragraph('last'), ...(copied ? [widget(OPENED, 'Clock')] : [])]);
  Y.applyUpdate(mine, Y.encodeStateAsUpdate(theirs));
  const editor = new Editor({ element: window.document.createElement('div'), extensions: [Document, Paragraph, Text, WidgetNode, Collaboration.configure({ document: mine })] });
  let at = -1;
  editor.state.doc.descendants((node, pos) => { if (at < 0 && node.type.name === 'widget') at = pos; });
  const find = widgetPlace(() => editor, at);

  const they: Theirs = { doc: theirs, it, itself: true, anew: false, renamed: false, twins: false };
  const hear = () => Y.applyUpdate(mine, Y.encodeStateAsUpdate(theirs, Y.encodeStateVector(mine)));
  for (const act of acts) {
    theirs.transact(() => ACTS[act]!(they));
    if (!atOnce) hear();
  }
  hear();

  const how = `${acts.join(', ')}${atOnce ? ', at once' : ''}${copied ? ', copied' : ''}`;
  const found = find(OPENED);
  const node = found && editor.state.doc.nodeAt(found.pos);
  const its = they.it ? String(they.it.getAttribute('src')) : null;
  if (found && (node?.attrs.src !== `/media/${found.name}` || node.attrs.src !== its || editor.state.doc.resolve(found.pos).index(0) !== where(they))) note('never-another', `${how}: ${found.name}`);
  // Under its own name it is found wherever it is. Made anew, while it keeps what it is called and what stands for it,
  // and no other is put in that is as much like it. Beside a copy its name tells nothing, so moved it is lost sight of.
  const byName = !they.anew && !copied;
  if (they.it && !found && (byName || (they.itself && (!they.anew || (!they.renamed && !they.twins))))) note('found-while-it-can-be-told', how);
  editor.destroy();
}

const names = Object.keys(ACTS);
let ways = 0;
for (const a of names) for (const b of names) for (const c of names) for (const atOnce of [false, true]) for (const copied of [false, true]) { ways += 1; go([a, b, c], atOnce, copied); }
console.log(`${ways} ways, ${broke.size} rules broken`);
for (const [rule, how] of broke) console.log(`${rule}: ${how}`);
process.exit(broke.size ? 1 : 0);
