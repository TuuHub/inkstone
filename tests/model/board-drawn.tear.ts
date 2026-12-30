// What a browser drew of a board is kept, and readers get it in place of what draws one
// (core/server/widgets.ts, with `drawnFrom` of board/drawn.ts): boards are made, and made again by
// a later version that draws otherwise; browsers fetch the page of one, take a while to draw it and
// send what they drew late, two of them at once, or never; and somebody who may write somewhere
// sends what no board ever drew.
//
// Covers: a reader gets what was drawn of that very board by what draws it now, or else what draws
// it; never what is no drawing, and never another than the first; how tall it is said to be is how
// tall it now is; and once a browser has looked at a board as it is now, readers get the drawing.
// Bounds: two boards, two versions, journeys of sixteen steps, the database in memory. What is sent
// first is believed where it could be a drawing: it stands in a frame without an origin, as
// whatever else that person may put into a text does. What may be in one: board-safe.fuzz.ts.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import type { Pages } from '#core/server/app.ts';
import type { Files } from '#core/server/files.ts';
import { openDatabase } from '#core/server/machine.ts';
import { Widgets } from '#core/server/widgets.ts';
import { boardCode, boardFrom } from '#board/board.ts';

type Act = { op: 'make' | 'fetch' | 'read' | 'look'; board: number } | { op: 'later' } | { op: 'send'; at: number } | { op: 'forge'; board: number; how: 'script' | 'open' | 'other' };

const ORIGIN = 'http://here';
const CODES = ['one', 'two'].map((text) => boardCode(boardFrom(JSON.stringify({ board: 1, id: text, items: [{ id: 'a', kind: 'card', x: 0, y: 0, text }] }))));
const FORGED = { script: '<div><script>ran()</script></div>', open: '<div>a</div></div><p>out</p>', other: '<div>ran()</div>' };
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

function open() {
  const db = openDatabase(':memory:');
  const kept = new Map<string, Uint8Array>();
  const files = {
    keepOwn: (type: string, bytes: Uint8Array) => {
      const name = `${new Bun.CryptoHasher('md5').update(bytes).digest('hex')}.${type === 'text/javascript' ? 'js' : 'html'}`;
      kept.set(name, bytes);
      return Promise.resolve(`/media/${name}`);
    },
    open: (name: string) => Promise.resolve(kept.has(name) ? { stream: () => new Blob([kept.get(name)! as Uint8Array<ArrayBuffer>]).stream() } : null),
  } as unknown as Files;
  const version = (at: number) => new Widgets(db, files, { index: () => Promise.resolve(''), file: (path) => Promise.resolve(new Response(`${path} ${at}`)) } satisfies Pages, ORIGIN, false);
  return {
    db, kept, version, widgets: version(1), now: 1,
    names: [] as string[],
    /** Which version made each, last. */
    by: [0, 0],
    /** The first that was sent of each and could be one, and by which version it was drawn. */
    first: [null, null] as ({ html: string; by: number } | null)[],
    /** Browsers that are at it. */
    going: [] as { board: number; page: string }[],
  };
}
type World = ReturnType<typeof open>;

const page = async (world: World, board: number, how = '') => (await world.widgets.serve(world.names[board]!, new Request(`${ORIGIN}/widget/${world.names[board]!}${how}`))).text();
const drewOf = (html: string) => html.match(/<script src="([^"]*)"><\/script><\/body>/u)?.[1] ?? '';
const versionOf = (world: World, drew: string) => Number(text(world.kept.get(drew.split('/').at(-1)!)!).split(' ')[1]);

async function send(world: World, board: number, drew: string, html: string, good: boolean): Promise<void> {
  const by = versionOf(world, drew);
  await world.widgets.measured(world.names[board]!, [by * 100], { html, all: { x: 0, y: 0, width: 9, height: 9 }, drew });
  if (good && by === world.by[board] && world.first[board]?.by !== by) world.first[board] = { html, by };
}
/** What a browser makes of the page it was given. */
const finish = (world: World, { board, page: said }: { board: number; page: string }) => {
  const drew = drewOf(said);
  return send(world, board, drew, `<div class="x6-graph">${said.match(/"text":"(\w+)"/u)![1]} ${versionOf(world, drew)} ${world.going.length}</div>`, true);
};

async function look(world: World, board: number, drawn = false): Promise<[string, string][]> {
  const wrong: [string, string][] = [];
  const said = await page(world, board);
  const first = world.first[board];
  const shown = said.match(/<div class="inkboard">(.+)<\/div><script>window\.__shown\(/u)?.[1];
  if (shown === undefined) {
    if (!said.includes('window.__board=')) wrong.push(['a-reader-gets-a-board', said.slice(-300)]);
    if (versionOf(world, drewOf(said)) !== world.by[board]) wrong.push(['it-is-drawn-by-what-draws-it-now', said.slice(-300)]);
    if (drawn || first?.by === world.by[board]) wrong.push(['what-was-drawn-is-given', said.slice(-300)]);
  } else if (first?.by !== world.by[board] || shown !== first?.html) wrong.push(['it-is-what-was-drawn-first-of-it-now', `${shown} / ${JSON.stringify(first)} / ${world.by[board]}`]);
  const tall = world.widgets.known(world.names[board]!);
  if (tall && tall[0] !== world.by[board]! * 100) wrong.push(['it-is-as-tall-as-it-now-is', `${tall[0]} by ${world.by[board]}`]);
  if (!tall && !world.widgets.waiting().includes(world.names[board]!)) wrong.push(['what-nobody-looked-at-waits', String(board)]);
  return wrong;
}

async function act(world: World, step: Act): Promise<[string, string][]> {
  if ('board' in step && step.op !== 'make' && !world.names[step.board]) return [];
  switch (step.op) {
    case 'make': {
      const { src } = await world.widgets.make(CODES[step.board]!);
      world.names[step.board] = src.split('/').at(-1)!;
      world.by[step.board] = world.now;
      return look(world, step.board);
    }
    // The server starts again, with what draws otherwise.
    case 'later': world.now = 2; world.widgets = world.version(2); return [];
    case 'fetch': world.going.push({ board: step.board, page: await page(world, step.board, '?whole') }); return [];
    case 'send': {
      const [one] = world.going.splice(step.at, 1);
      if (!one) return [];
      await finish(world, one);
      return look(world, one.board);
    }
    case 'look': await finish(world, { board: step.board, page: await page(world, step.board, '?whole') }); return look(world, step.board, true);
    case 'forge': await send(world, step.board, drewOf(await page(world, step.board, '?whole')), FORGED[step.how], step.how === 'other'); return look(world, step.board);
    case 'read': return look(world, step.board);
  }
}

const desk = host<World, Act, [string, string][], null>({
  open, act, observe: async () => null, close: async (world) => { world.db.close(); },
});

const STEPS = 16;
export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-drawn',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'later' }),
    ...[0, 1].flatMap((board) => [
      choice<Act>({ op: 'make', board }, 3), choice<Act>({ op: 'fetch', board }, 3), choice<Act>({ op: 'read', board }), choice<Act>({ op: 'look', board }),
      ...(['script', 'open', 'other'] as const).map((how) => choice<Act>({ op: 'forge', board, how })),
    ]),
    ...[0, 1].map((at) => choice<Act>({ op: 'send', at }, 3)),
  ],
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});
