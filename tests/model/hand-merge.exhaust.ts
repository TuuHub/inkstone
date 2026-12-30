// Three who change one widget on the screen, on `mergeChanges` itself: each opens it at some
// moment, moves, colours, takes back or leaves what is there, and saves at some later one. What
// stands in the end is, for each thing that can be changed, what the last to save made of it who
// changed it, and nobody who left it alone has a say.
// Bounds: two things (a box moved, its colour), each there or not at the start and given one of
// two values or taken back; every order in which three open and save.
//
// Not here: which widget of the text it is put back into (hand-place.exhaust.ts).
const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { mergeChanges } = await import(`${root}/packages/widgets/src/changes.ts`) as typeof import('../../packages/widgets/src/changes.ts');
type Changes = import('../../packages/widgets/src/changes.ts').Changes;

const AT = { tag: 'rect', cls: '', geo: '', text: '', data: '', path: 'svg:0/rect:0' };
const record = [
  (value: number) => ({ op: 'box' as const, at: AT, dx: value, dy: 0 }),
  (value: number) => ({ op: 'color' as const, at: AT, prop: 'fill' as const, value: `#00${value}` }),
];
/** Per thing: not changed on the screen, or how it was left. Zero is taken back. */
type Held = [number, number];
const changes = (held: Held): Changes | null => {
  const list = held.flatMap((value, index) => (value ? [record[index]!(value)] : []));
  return list.length ? { width: 640, list } : null;
};
const said = (of: Changes | null) => record.map((make) => of?.list.find((one) => one.op === make(1).op))
  .map((one) => (!one ? 0 : one.op === 'box' ? one.dx : one.op === 'color' ? Number(one.value.slice(-1)) : -1));

/** `null`: left alone. */
const DOES: (number | null)[] = [null, 0, 2, 3];
const acts = DOES.flatMap((box) => DOES.map((colour) => [box, colour] as const));
/** Every order of opening and saving, of which each does both, in that order. */
function orders(left: string[]): string[][] {
  if (!left.length) return [[]];
  return left.flatMap((next, at) => {
    if (left.indexOf(next) !== at) return [];
    return orders(left.toSpliced(at, 1)).map((rest) => [next, ...rest]);
  });
}
const ORDERS = orders(['a', 'a', 'b', 'b', 'c', 'c']).filter((order) => order.indexOf('a') < order.indexOf('b') && order.indexOf('b') < order.indexOf('c'));

const broke = new Map<string, string>();
let ways = 0;
for (const start of [[0, 0], [1, 0], [0, 1], [1, 1]] as Held[]) for (const order of ORDERS) for (const a of acts) for (const b of acts) for (const c of [[null, null], [null, 2], [0, null]] as const) {
  ways += 1;
  const does = { a, b, c };
  let stored = changes(start);
  const should: number[] = [...start];
  const began: Record<string, Changes | null> = {};
  for (const who of order as (keyof typeof does)[]) {
    if (!(who in began)) { began[who] = stored; continue; }
    const mine = said(began[who]!) as Held;
    does[who].forEach((value, index) => {
      // Given what it had is nothing done.
      if (value === null || value === mine[index]) return;
      mine[index] = value;
      should[index] = value;
    });
    stored = mergeChanges(began[who]!, stored, changes(mine));
    const is = said(stored);
    if (is.join() !== should.join() && !broke.has('only-what-was-changed-counts')) broke.set('only-what-was-changed-counts', `${order.join('')} from ${start}: ${JSON.stringify(does)}, stands ${is} and should ${should}`);
  }
}
console.log(`${ways} ways, ${broke.size} rules broken`);
for (const [rule, how] of broke) console.log(`${rule}: ${how}`);
process.exit(broke.size ? 1 : 0);
