// Two agents change a board in a post while its owner is on it, on the code that does it
// (core/server/boards.ts, board-before.ts and unread.ts) and the store itself, in memory. Each
// agent reads the board and writes on it; a picture takes until it is made, and the owner writes,
// an agent loses its right or the other one writes meanwhile; the owner looks at the text without
// what they did, takes it back or keeps it.
//
// Covers: no word that the owner wrote is gone, whatever agents change or whoever takes it back;
// none stands twice; an agent that may not any more writes nothing; the picture in the text holds
// what an agent wrote; what one agent did and nobody else touched is gone once it is taken back; the
// view without an agent shows the board as its map would be.
// Bounds: two cards to begin with, two agents, journeys of sixteen steps.
// Not here: the canvas and what two people do on it (board.tear.ts), when the canvas takes a picture
// (board-picture.tear.ts), making the picture itself, the tools an agent calls (tests/widgets.test.ts).
// An agent that sends a change before it has heard of what it asked for earlier: that one is taken
// as written on the answer to it, and may replace what the owner wrote in the same card meanwhile.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import * as Y from 'yjs';

import { changeBoard, readBoard, refreshBoards, type Reader, type Words } from '#core/server/boards.ts';
import { pictureBoards } from '#core/server/board-before.ts';
import { openDatabase } from '#core/server/machine.ts';
import { Mistake } from '#core/server/mistake.ts';
import { Store } from '#core/server/store.ts';
import { Texts } from '#core/server/text.ts';
import { UnreadEdits } from '#core/server/unread.ts';
import { widgetName } from '#core/shared/text/widgets.ts';
import type { Widgets } from '#core/server/widgets.ts';
import { joinLive, liveName, readLive, writeLive } from '#widgets/board-live.ts';
import { boardCode, boardFrom, type Item } from '#widgets/board.ts';
import { changeIn } from '#merge/yjs.ts';

const AGENTS = ['wren', 'lark'] as const;
type Agent = (typeof AGENTS)[number];
type Act =
  | { op: 'type'; at: number }
  | { op: 'made' }
  | { op: 'read' | 'add' | 'revoke'; who: Agent }
  | { op: 'append' | 'remove'; who: Agent; at: number }
  | { op: 'take' | 'keep' | 'view'; whose: Agent | null };

const POST = 'post-board';
const FIRST = boardCode(boardFrom(JSON.stringify({ board: 1, id: 'b', items: [
  { id: 'c1', kind: 'card', x: 0, y: 0, w: 240, h: 96, text: 'p001' },
  { id: 'c2', kind: 'card', x: 300, y: 0, w: 240, h: 96, text: 'p002' },
] })));
const NAME = liveName('b');
const wordsIn = (text = '') => text.match(/[a-z]\d{3}/gu) ?? [];
const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };

function open() {
  const db = openDatabase(':memory:');
  const store = new Store(db);
  const codes = new Map<string, string>();
  const keep = (code: string) => {
    const name = `${new Bun.CryptoHasher('md5').update(code).digest('hex')}.html`;
    codes.set(name, code);
    return { src: `http://here/media/${name}`, title: '', notes: [], sizes: null };
  };
  const waiting: (() => void)[] = [];
  const widgets = {
    able: true,
    code: async (src: string) => codes.get(widgetName(src) ?? src) ?? null,
    make: (code: string) => new Promise((resolve) => { waiting.push(() => resolve(keep(code))); }),
  } as unknown as Widgets;
  store.apply({ id: crypto.randomUUID(), model: 'post', record: POST, op: 'create', set: { title: 'Plan', slug: 'plan', lang: 'en' }, at: new Date().toISOString() }, 'owner');
  const texts = new Texts([]);
  const doc = store.doc(POST);
  const made = changeIn(doc, () => {
    const node = new Y.XmlElement('widget');
    node.setAttribute('src', keep(FIRST).src);
    texts.fragment(doc).push([node]);
  })!;
  store.write(POST, made, 'owner');
  const known = new Map<Agent, Words>();
  const reader = (who: Agent): Reader => ({ knew: () => known.get(who) ?? null, saw: (_, __, words) => { known.set(who, words); } });
  return {
    db, store, codes, texts, widgets, keep, waiting, reader, known,
    unread: new UnreadEdits(store),
    boards: { store, texts, widgets },
    count: 100,
    /** The owner's words, and those of them that an agent took out with a card it had read. */
    mine: new Set(['p001', 'p002']),
    given: new Set<string>(),
    /** Whose word it is, and which of those the owner has not looked at. */
    by: new Map<string, Agent>(),
    unseen: new Set<string>(),
    /** The words that were there when an agent lost its right. */
    had: new Map<Agent, Set<string>>(),
    wrong: [] as [string, string][],
    busy: new Set<Promise<unknown>>(),
    /** Who has asked for something and not heard of it yet, and how often. */
    asking: new Map<Agent, number>(),
  };
}
type World = ReturnType<typeof open>;

/** The board as the owner has it: what is in the map, or else the picture. */
function board(world: World, doc: Y.Doc = world.store.doc(POST)): Item[] {
  const map = doc.getMap(NAME);
  return (readLive(map) ?? boardFrom(pictured(world, doc))).items;
}
function pictured(world: World, doc: Y.Doc = world.store.doc(POST)): string {
  const node = world.texts.fragment(doc).get(0) as Y.XmlElement;
  return world.codes.get(widgetName(String(node.getAttribute('src')))!)!;
}
const words = (items: Item[]) => items.flatMap(({ text }) => wordsIn(text));
const next = (world: World, letter: string) => `${letter}${String(world.count += 1).padStart(3, '0')}`;

/** What an agent asks for, which may have to wait for a picture. */
function start(world: World, work: () => Promise<unknown>, after: () => void = () => {}): void {
  const under = work().catch((error: unknown) => { if (!(error instanceof Mistake)) world.wrong.push(['it-does-not-break', String(error)]); }).finally(after);
  world.busy.add(under);
  void under.then(() => world.busy.delete(under));
}

/** Counts what is asked for, and gives what to do once it is answered. */
function waits(world: World, who: Agent): () => void {
  world.asking.set(who, (world.asking.get(who) ?? 0) + 1);
  return () => { world.asking.set(who, world.asking.get(who)! - 1); };
}

function ask(world: World, who: Agent, items: object[], word: string | null, gone: string[]): void {
  const still = () => { if (world.had.has(who)) throw new Mistake('You may not any more.'); };
  const heard = waits(world, who);
  start(world, async () => {
    const { own } = await changeBoard(world.boards, POST, 'b', { items }, who, still, world.reader(who));
    if (!own) return;
    world.unread.noteBody(POST, POST, own.before, own.update, who, '', true);
    if (word) {
      world.unseen.add(word);
      if (!words(boardFrom(pictured(world)).items).includes(word)) world.wrong.push(['the-picture-holds-the-change', `${word}: ${pictured(world)}`]);
    }
    for (const lost of gone) if (world.mine.has(lost)) world.given.add(lost);
  }, heard);
}

async function move(world: World, act: Act): Promise<void> {
  if (act.op === 'made') { world.waiting.shift()?.(); return; }
  if (act.op === 'type') {
    const doc = world.store.doc(POST);
    const map = doc.getMap(NAME);
    const change = changeIn(doc, () => doc.transact(() => {
      const now = joinLive(map, pictured(world, doc));
      const card = now.items.at(act.at);
      if (!card) return;
      const word = next(world, 'p');
      world.mine.add(word);
      writeLive(map, { ...now, items: now.items.map((item) => (item.id === card.id ? { ...item, text: `${item.text ?? ''}\n${word}` } : item)) });
    }));
    if (change) world.store.write(POST, change, 'owner');
    return;
  }
  if ('whose' in act) {
    const whose = act.whose ?? undefined;
    const theirs = (word: string) => !world.mine.has(word) && (!act.whose || world.by.get(word) === act.whose);
    if (act.op === 'view') {
      const doc = world.unread.without(POST, POST, whose);
      if (!doc) return;
      // Its pictures are made at once.
      await pictureBoards({ able: true, code: world.widgets.code, make: async (code: string) => world.keep(code) } as unknown as Widgets, doc, world.texts.fragment(doc));
      const map = doc.getMap(NAME);
      if (!readLive(map)) return;
      const held = readLive(map)!.items;
      const shown = boardFrom(pictured(world, doc)).items;
      const said = (items: Item[]) => JSON.stringify(items.map(({ id, text }) => [id, text ?? '']).sort());
      if (said(held) !== said(shown)) world.wrong.push(['the-view-shows-its-board', `${said(shown)} for ${said(held)}`]);
      return;
    }
    if (act.op === 'take') {
      // A card that holds nothing but what is being taken back was put there by them.
      const theirsAlone = board(world).filter(({ id, text }) => id.startsWith('n') && wordsIn(text).every((word) => theirs(word) && world.unseen.has(word)));
      const bodies = world.unread.takeBack(POST, 'owner', whose);
      const after = board(world);
      for (const { id, text } of theirsAlone) if (bodies.length && after.some((item) => item.id === id && wordsIn(item.text).some(theirs))) world.wrong.push(['what-is-taken-back-is-gone', `${id} ${text}`]);
      for (const word of [...world.unseen]) if (theirs(word)) world.unseen.delete(word);
      for (const body of bodies) start(world, () => refreshBoards(world.boards, body, 'owner'));
      return;
    }
    world.unread.keep(POST, whose);
    for (const word of [...world.unseen]) if (theirs(word)) world.unseen.delete(word);
    return;
  }
  const { who } = act;
  if (act.op === 'revoke') { if (!world.had.has(who)) world.had.set(who, new Set(words(board(world)))); return; }
  if (act.op === 'read') { if (!world.had.has(who)) start(world, () => readBoard(world.boards, POST, 'b', world.reader(who)), waits(world, who)); return; }
  if (world.asking.get(who)) return;
  if (act.op === 'add') {
    const word = next(world, who[0]!);
    world.by.set(word, who);
    ask(world, who, [{ id: `n${word}`, kind: 'card', x: 0, y: 200 + world.count * 2, text: word }], word, []);
    return;
  }
  // Only what it has read does it write on or take away.
  if (!('at' in act)) return;
  const had = Object.entries(world.known.get(who) ?? {});
  const [id, was] = had[act.at % (had.length || 1)] ?? [];
  if (!id || !board(world).some((item) => item.id === id)) return;
  if (act.op === 'remove') { ask(world, who, [{ id, gone: true }], null, wordsIn(was!.text)); return; }
  const word = next(world, who[0]!);
  world.by.set(word, who);
  ask(world, who, [{ id, text: `${was!.text ?? ''}\n${word}` }], word, []);
}

function glance(world: World): [string, string][] {
  const wrong = [...world.wrong];
  const all = words(board(world));
  const there = new Set(all);
  for (const word of world.mine) if (!there.has(word) && !world.given.has(word)) wrong.push(['no-word-of-the-owner-is-lost', `${word}: ${JSON.stringify(board(world).map(({ text }) => text))}`]);
  if (there.size !== all.length) wrong.push(['no-word-stands-twice', JSON.stringify(board(world).map(({ text }) => text))]);
  for (const [who, had] of world.had) for (const word of all) if (world.by.get(word) === who && !had.has(word)) wrong.push(['a-right-taken-away-stays', `${who} wrote ${word}`]);
  return wrong;
}

const desk = host<World, Act, null, [string, string][]>({
  open: async () => open(),
  act: async (world, act) => { await move(world, act); await settle(); return null; },
  observe: async (world) => glance(world),
  // What still waits is let finish, or the next journey would wait behind it.
  close: async (world) => {
    for (let round = 0; round < 40 && world.busy.size; round += 1) { for (const made of world.waiting.splice(0)) made(); await settle(); }
    world.db.close();
  },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-agent',
  maxSteps: 16,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'made' }, 16),
    ...[0, -1].map((at) => choice<Act>({ op: 'type', at }, 8)),
    ...AGENTS.flatMap((who) => [
      choice<Act>({ op: 'read', who }, 8),
      choice<Act>({ op: 'add', who }, 3),
      choice<Act>({ op: 'revoke', who }),
      ...[0, 1].flatMap((at) => [choice<Act>({ op: 'append', who, at }, 5), choice<Act>({ op: 'remove', who, at })]),
    ]),
    ...[...AGENTS, null].flatMap((whose) => [choice<Act>({ op: 'take', whose }, 2), choice<Act>({ op: 'keep', whose }), choice<Act>({ op: 'view', whose })]),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => { for (const [rule, said] of world.snapshots.desk) assert(false, rule, said); },
});
