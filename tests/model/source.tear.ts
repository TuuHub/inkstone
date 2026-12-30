// The text as Markdown beside the text everybody shares (source-shared.ts): what
// is typed goes in after a rest, and what others write comes around it, late, in
// part, or in the middle of the typing.
//
// Covers: no word typed here or written by others is lost, and none stands
// twice; once it has all gone in and arrived, the Markdown has every word.
// Bounds: journeys of fourteen steps; each of the two writes in a paragraph of
// its own and on new ones, at the start and at the end, and nothing is taken away.
// With code begun in it, only that nothing is lost: what is made of it can then
// stand twice, as below.
// Not here: the two editors and the screen (tests/browser), what both change in
// one paragraph: then both of what they made of it stand, words and all
// (tests/source.test.ts). The same happens today where the shared text writes what was typed
// otherwise than it was typed, as with one line break for a new paragraph: the
// next hearing takes that for something typed since.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import { getSchema } from '@tiptap/core';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import * as Y from 'yjs';

import { Texts } from '#core/server/text.ts';
import { readShared } from '#text/yjs.ts';
import { Letters, Line, Lines, linesOf, markdownOf } from '../../src/client/editor/source-lines.ts';
import { linkSource } from '../../src/client/editor/source-shared.ts';
import { piecesOf } from '../../src/client/editor/source.ts';

type Act =
  | { op: 'type' | 'theirs'; anew: boolean; last: boolean }
  | { op: 'fence' | 'settle' | 'hear' | 'arrive' | 'done' };

const texts = new Texts([]);
const markdownThere = (doc: Y.Doc) => piecesOf(readShared(doc.getXmlFragment('default'), texts.schema), (block) => texts.blockMarkdown(block.toJSON())).markdown;

const DOCUMENT = getSchema([Lines, Line, Letters]);
const stateOf = (markdown: string) => EditorState.create({ doc: DOCUMENT.nodeFromJSON(linesOf(markdown)) });

function open() {
  const [mine, theirs] = [new Y.Doc(), new Y.Doc()];
  [mine.clientID, theirs.clientID] = [1, 2];
  // A paragraph for each, as two who write do not write in the same words.
  theirs.transact(() => {
    theirs.getXmlFragment('default').push(['mine', 'theirs'].map((own) => {
      const paragraph = new Y.XmlElement('paragraph');
      paragraph.insert(0, [new Y.XmlText(own)]);
      return paragraph;
    }));
  });
  Y.applyUpdate(mine, Y.encodeStateAsUpdate(theirs));
  const link = linkSource(mine, texts, () => markdownThere(mine));
  const view = {
    state: stateOf(link.start),
    dispatch(tr: Transaction) { this.state = this.state.apply(tr); },
  };
  return { mine, theirs, link, view, words: [] as string[], count: 0, fenced: false };
}
type World = ReturnType<typeof open>;

const word = (world: World) => { const next = `w${world.count += 1}q`; world.words.push(next); return next; };

/** Both ways. */
function arrive({ mine, theirs }: World): void {
  Y.applyUpdate(mine, Y.encodeStateAsUpdate(theirs, Y.encodeStateVector(mine)));
  Y.applyUpdate(theirs, Y.encodeStateAsUpdate(mine, Y.encodeStateVector(theirs)));
}

/** Where the line ends that begins so, or else the last. */
function endOf(state: EditorState, begins: string): number {
  let end = state.doc.content.size - 1;
  state.doc.forEach((node, offset) => { if (node.textContent.startsWith(begins)) end = offset + node.nodeSize - 1; });
  return end;
}

function move(world: World, act: Act): void {
  const { view, link, theirs } = world;
  switch (act.op) {
    case 'type': {
      // On a line of its own, before all or after all.
      if (act.anew) view.dispatch(view.state.tr.insert(act.last ? view.state.doc.content.size : 0, DOCUMENT.nodeFromJSON(linesOf(act.last ? `\n${word(world)}` : `${word(world)}\n`)).content));
      else view.dispatch(view.state.tr.insertText(` ${word(world)}`, endOf(view.state, 'mine')));
      break;
    }
    // The marks around code, typed and not closed yet.
    case 'fence': world.fenced = true; view.dispatch(view.state.tr.insert(view.state.doc.content.size, DOCUMENT.nodeFromJSON(linesOf('```')).content)); break;
    case 'theirs': {
      const fragment = theirs.getXmlFragment('default');
      const texts_ = (fragment.toArray() as Y.XmlElement[]).map((block) => block.get(0));
      const own = texts_.find((text): text is Y.XmlText => text instanceof Y.XmlText && text.toString().startsWith('theirs'));
      if (!act.anew && own) own.insert(own.length, ` ${word(world)}`);
      else {
        const paragraph = new Y.XmlElement('paragraph');
        paragraph.insert(0, [new Y.XmlText(word(world))]);
        fragment.insert(act.last ? fragment.length : 0, [paragraph]);
      }
      break;
    }
    case 'settle': link.settle(view); break;
    case 'hear': link.hear(view); break;
    case 'arrive': arrive(world); break;
    // Put away, and opened again.
    case 'done':
      link.settle(view, true);
      world.link = linkSource(world.mine, texts, () => markdownThere(world.mine));
      view.state = stateOf(world.link.start);
      break;
  }
}

function look(world: World): [string, string][] {
  const wrong: [string, string][] = [];
  const typed = markdownOf(world.view.state.doc);
  const [mine, theirs] = [markdownThere(world.mine), markdownThere(world.theirs)];
  for (const one of world.words) {
    if (![typed, mine, theirs].some((said) => said.includes(one))) wrong.push(['no-word-is-lost', one]);
    if (!world.fenced && [typed, mine, theirs].some((said) => said.split(one).length > 2)) wrong.push(['no-word-stands-twice', one]);
  }
  return wrong;
}

/** Nobody types, and all of it gets everywhere. */
function calm(world: World): [string, string][] {
  world.link.settle(world.view, true);
  arrive(world);
  world.link.settle(world.view, true);
  arrive(world);
  const [typed, shared] = [markdownOf(world.view.state.doc), markdownThere(world.theirs)];
  return world.words.flatMap((one): [string, string][] => (typed.includes(one) && shared.includes(one) ? [] : [['all-of-it-gets-there', one]]));
}

type Move = Act | { op: 'calm' };

const desk = host<World & { wrong: [string, string][] }, Move, null, { wrong: [string, string][] }>({
  open: async () => Object.assign(open(), { wrong: [] }),
  act: async (world, act) => {
    if (act.op === 'calm') world.wrong.push(...calm(world));
    else move(world, act);
    return null;
  },
  observe: async (world) => ({ wrong: [...world.wrong, ...look(world)] }),
  close: async () => undefined,
});

export default test<Move, Record<string, never>, { desk: typeof desk }>({
  id: 'source',
  maxSteps: 14,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Move>[] => [
    ...(['type', 'theirs'] as const).flatMap((op) => [
      choice<Move>({ op, anew: false, last: true }, 6),
      choice<Move>({ op, anew: true, last: true }, 2),
      choice<Move>({ op, anew: true, last: false }, 2),
    ]),
    choice<Move>({ op: 'fence' }),
    choice<Move>({ op: 'settle' }, 4),
    choice<Move>({ op: 'hear' }, 3),
    choice<Move>({ op: 'arrive' }, 5),
    choice<Move>({ op: 'done' }),
    choice<Move>({ op: 'calm' }, 2),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    for (const [rule, what] of world.snapshots.desk.wrong) assert(false, rule, `${rule} ${what}`);
  },
});
