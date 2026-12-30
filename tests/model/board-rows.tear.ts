// A row of a checklist, held while others write in it (`keepRows`, client/board/rows.ts): one
// presses the box of a row, or drags a row to another place, while another writes rows in above,
// takes some out and ticks them. What is written shows here late.
//
// Covers: a press or a drag does what it does to the row that was pressed, or to nothing; a box
// that another ticked meanwhile is not unticked again; a row that is moved goes where it was let
// go, and no other goes anywhere; another pointer beside the one that holds it does nothing to it.
// Bounds: one list of up to six rows with words of their own, journeys of eight steps. The graph
// and the page are stand-ins that draw each row twenty high; what a tick and a move do to the
// words is that of widgets/board-rows.ts.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { moved, rowsOf, ticked } from '#widgets/board-rows.ts';
import { keepRows, type Rows } from '../../src/client/board/rows.ts';

const listening = new Map<string, Set<(event: unknown) => void>>();
/** All who hear of it, as a page tells them. */
const tell = (name: string, event: object) => { for (const run of [...listening.get(name) ?? []]) run({ type: name, ...event }); };
const element = () => ({ style: {}, setAttribute: () => undefined, removeAttribute: () => undefined, remove: () => undefined, hidden: false, className: '', textContent: '' });
Object.assign(globalThis, {
  addEventListener: (name: string, run: (event: unknown) => void) => { listening.set(name, (listening.get(name) ?? new Set()).add(run)); },
  removeEventListener: (name: string, run: (event: unknown) => void) => { listening.get(name)?.delete(run); },
  document: { createElement: element },
});

const HIGH = 20;
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });
const linesOf = (text: string) => { const lines = text.split('\n'); return rowsOf('checklist', text).map((at) => lines[at]!); };
const words = (line: string) => line.slice(4);
const done = (line: string) => line.startsWith('[x]');

type Act = { op: 'press' | 'drag' | 'add' | 'take' | 'tick' | 'release' | 'other'; at: number } | { op: 'show' };

function open() {
  listening.clear();
  const world = {
    /** What the list says, and what of that is on the graph. */
    said: '[ ] a\n[ ] b\n[ ] c', shown: '[ ] a\n[ ] b\n[ ] c',
    count: 0,
    /** The row that is held, as it read, and where the pointer is. */
    held: null as { line: string; drag: boolean; y: number } | null,
    wrong: [] as [string, string][],
    rows: null as Rows | null,
    press: (_: unknown) => {},
  };
  const list = () => linesOf(world.shown).map((line, at) => ({
    textContent: words(line), offsetWidth: 100, getBoundingClientRect: () => rect(0, at * HIGH, 100, HIGH),
    hasAttribute: () => done(line), setAttribute: () => undefined, removeAttribute: () => undefined,
    querySelector: () => ({ getBoundingClientRect: () => rect(0, at * HIGH, HIGH, HIGH) }),
  }));
  const cell = { id: 'l', getData: () => ({ kind: 'checklist' }), getZIndex: () => 0 };
  const view = { container: { querySelectorAll: list, querySelector: () => ({ getBoundingClientRect: () => rect(0, 0, 100, 1000) }) } };
  const graph = { on: (_: string, run: (args: unknown) => void) => { world.press = run; }, getCellById: () => cell, getNodes: () => [cell], findViewByCell: () => view, zoom: () => 1 };
  const stage = { parentElement: { append: () => undefined, getBoundingClientRect: () => rect(0, 0, 100, 1000) } };
  /** The row that was pressed is the only one the press may do something to. */
  const only = (line: string, what: string) => { if (words(line) !== words(world.held!.line)) world.wrong.push(['the-row-that-was-pressed', `${what} ${words(line)}, pressed ${words(world.held!.line)}`]); };
  world.rows = keepRows(stage as never, graph as never, {
    catchUp: () => { world.shown = world.said; },
    tick: (_, row) => {
      const line = linesOf(world.shown)[row]!;
      only(line, 'ticked');
      if (done(line) !== done(world.held!.line)) world.wrong.push(['a-tick-of-another-stays', words(line)]);
      world.said = world.shown = ticked(world.shown, row);
    },
    move: (from, to) => {
      only(linesOf(world.said)[from.row] ?? '', 'moved');
      const all = moved('checklist', { text: world.said, row: from.row }, { text: world.said, row: to.row }, true);
      if (!all) return;
      const before = linesOf(world.said).map(words);
      // Taken out, and then put in: in one list both are done to the same words.
      for (const { at, gone, put } of [...all.from, ...all.to]) world.said = world.said.slice(0, at) + put + world.said.slice(at + gone);
      world.shown = world.said;
      const [one] = before.splice(from.row, 1);
      before.splice(to.row > from.row ? to.row - 1 : to.row, 0, one!);
      const after = linesOf(world.said).map(words);
      if (after.join() !== before.join()) world.wrong.push(['a-moved-row-goes-where-it-was-let-go', `${after.join()}, not ${before.join()}`]);
    },
  });
  return world;
}
type World = ReturnType<typeof open>;

function act(world: World, step: Act): void {
  const lines = linesOf(world.said);
  switch (step.op) {
    case 'other': {
      if (!world.held) break;
      // A pen or a mouse beside the finger presses, moves and lets go, on another row or on nothing.
      const before = world.said;
      tell('pointerdown', { pointerId: 2, pointerType: 'pen', isPrimary: true });
      if (step.at < 3) world.press({ e: { originalEvent: {}, clientX: 5, clientY: step.at * HIGH + HIGH / 2 }, node: { id: 'l', getData: () => ({ kind: 'checklist' }) } });
      tell('pointermove', { pointerId: 2, clientX: 60, clientY: 0 });
      tell(step.at % 2 ? 'pointercancel' : 'pointerup', { pointerId: 2, clientX: 60, clientY: 0 });
      if (world.held && world.said !== before) world.wrong.push(['the-pointer-that-pressed', `another did ${world.said} to ${before}`]);
      break;
    }
    case 'show': world.shown = world.said; break;
    case 'add': if (lines.length < 6) world.said = lines.toSpliced(step.at % (lines.length + 1), 0, `[ ] n${world.count += 1}`).join('\n'); break;
    case 'take': if (lines.length > 1) world.said = lines.toSpliced(step.at % lines.length, 1).join('\n'); break;
    case 'tick': world.said = ticked(world.said, step.at % lines.length); break;
    case 'press': case 'drag': {
      if (world.held) break;
      const shown = linesOf(world.shown);
      const at = step.at % shown.length;
      // On the box, or on the words beside it.
      const [x, y] = [step.op === 'press' ? 5 : 60, at * HIGH + HIGH / 2];
      world.held = { line: shown[at]!, drag: step.op === 'drag', y };
      tell('pointerdown', { pointerId: 1, pointerType: 'mouse', isPrimary: true });
      world.press({ e: { originalEvent: {}, clientX: x, clientY: y }, node: { id: 'l', getData: () => ({ kind: 'checklist' }) } });
      if (step.op === 'drag') tell('pointermove', { pointerId: 1, clientX: 60, clientY: 0 });
      break;
    }
    case 'release': {
      if (!world.held) break;
      // What was dragged is let go before any of the rows, or after the last.
      tell('pointerup', { pointerId: 1, clientX: 60, clientY: world.held.drag ? step.at * HIGH + 1 : world.held.y });
      world.held = null;
      break;
    }
  }
}

const desk = host<World, Act, [string, string][] | null, null>({
  open: async () => open(),
  act: async (world, step) => { act(world, step); return world.wrong; },
  observe: async () => null,
  close: async (world) => { world.rows!.stop(); },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-rows',
  maxSteps: 8,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'show' }, 4), ...[0, 1, 2, 3].map((at) => choice<Act>({ op: 'release', at }, 2)),
    ...[0, 1, 2].flatMap((at) => (['press', 'drag', 'add', 'take', 'tick', 'other'] as const).map((op) => choice<Act>({ op, at }, 2))),
  ],
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});
