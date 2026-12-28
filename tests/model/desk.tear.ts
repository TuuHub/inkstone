// A page of the manual that its reader writes in (desk-kept.ts): they write in
// it and in its title, rest, turn away, close it and open it again, the page as
// it was is put back while they have it open, and a copy from an earlier version
// of the app lies there.
//
// Covers: what was written is there again once they rested, turned away or
// closed it; what was put in its place is not written over; a copy that can no
// longer be read gives way to the page as it was.
// Bounds: one page, journeys of twelve steps.
// Not here: the editor and its caret (tests/desk.test.ts), a browser that takes
// nothing, two tabs.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import { yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';

const shelf = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => { shelf.set(key, value); }, removeItem: (key: string) => { shelf.delete(key); } } });
const { makeReader } = await import('../../src/client/library.tsx');
const { copyOf, swapCopy } = await import('../../src/client/copies.ts');
const { keeper, takenUp } = await import('../../src/client/desk-kept.ts');
const { schema } = makeReader({ songSources: [], directives: {}, code: {}, previews: false });

type Act = { op: 'write' | 'title' | 'rest' | 'turnAway' | 'close' | 'open' | 'putBack' | 'olden' };

const ID = 'write';
const pageOf = (words: string[]) => schema.nodeFromJSON({ type: 'doc', content: words.map((word) => ({ type: 'paragraph', content: [{ type: 'text', text: word }] })) }).toJSON() as object;
const PLAIN = { title: 'Rain', text: pageOf(['rain']) };

interface Page { title: string; words: string[]; keeping: ReturnType<typeof keeper>; last: () => void }

function open() {
  shelf.clear();
  const world = { page: null as Page | null, timers: new Map<number, () => void>(), timer: 0, count: 0, /** What has to be there when it is opened. */ owed: { title: PLAIN.title, words: ['rain'] }, broke: new Set<string>() };
  Object.assign(globalThis, { window: { setTimeout: (work: () => void) => { world.timers.set(world.timer += 1, work); return world.timer; }, clearTimeout: (id: number) => world.timers.delete(id) } });
  return world;
}
type World = ReturnType<typeof open>;

const textOf = (words: string[]) => JSON.stringify(pageOf(words));

function move(world: World, { op }: Act): void {
  const { page } = world;
  /** What is on the page is from now on owed to whoever wrote it. */
  const owe = () => { if (page) world.owed = { title: page.title, words: [...page.words] }; };
  switch (op) {
    case 'open': {
      if (page) return;
      const { doc, title } = takenUp(schema, ID, PLAIN);
      const node = yXmlFragmentToProseMirrorRootNode(doc.getXmlFragment('default'), schema);
      const words = node.content.content.map((one) => one.textContent);
      if (title !== world.owed.title || words.join() !== world.owed.words.join()) world.broke.add(world.owed.words.join() === 'rain' ? 'what-was-put-in-its-place-stays' : 'what-was-written-is-there-again');
      const keeping = keeper(ID, PLAIN, () => undefined);
      const next: Page = { title, words, keeping, last: () => undefined };
      next.last = keeping.read(() => ({ title: next.title, text: pageOf(next.words) })).last;
      world.page = next;
      return;
    }
    case 'write': case 'title': {
      if (!page) return;
      if (op === 'write') page.words.push(`w${world.count += 1}`);
      else page.title = `t${world.count += 1}`;
      page.keeping.soon();
      return;
    }
    case 'rest': { const due = [...world.timers.values()]; world.timers.clear(); for (const work of due) work(); if (due.length && !turned.has(world)) owe(); return; }
    case 'turnAway': case 'close': {
      if (!page) return;
      if (world.timers.size && !turned.has(world)) owe();
      page.last();
      if (op === 'close') { world.page = null; turned.delete(world); world.timers.clear(); }
      return;
    }
    case 'putBack':
      swapCopy(ID, null);
      world.owed = { title: PLAIN.title, words: ['rain'] };
      if (page) turned.add(world);
      return;
    case 'olden':
      if (page) return;
      shelf.set([...shelf.keys()][0] ?? `doc:en:${ID}`, JSON.stringify({ title: 'Old', text: { type: 'doc', content: [{ type: 'hologram' }] } }));
      world.owed = { title: 'Old', words: ['rain'] };
  }
}
/** The page that is open holds what something else was put in the place of. */
const turned = new WeakSet<World>();

const desk = host<World, Act, null, { wrong: string[]; kept: string }>({
  open: async () => open(),
  act: async (world, act) => {
    try { move(world, act); } catch { world.broke.add('it-opens'); }
    return null;
  },
  observe: async (world) => {
    const kept = copyOf(ID);
    // What is owed is what lies there, but while an earlier kind of copy does.
    if (kept?.title !== 'Old' && (kept?.title ?? PLAIN.title) + JSON.stringify(kept?.text ?? PLAIN.text) !== world.owed.title + textOf(world.owed.words) && !world.timers.size) world.broke.add(turned.has(world) ? 'what-was-put-in-its-place-stays' : 'what-was-written-is-there-again');
    return { wrong: [...world.broke], kept: JSON.stringify(kept) };
  },
  close: async () => undefined,
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'desk',
  maxSteps: 12,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => (['write', 'title', 'rest', 'turnAway', 'close', 'open', 'putBack', 'olden'] as const).map((op) => choice<Act>({ op }, op === 'open' || op === 'write' ? 4 : op === 'olden' ? 1 : 2)),
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    for (const rule of world.snapshots.desk.wrong) assert(false, rule, rule);
  },
});
