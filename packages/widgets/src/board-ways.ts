// Which way the lines between things go, found by libavoid: in right angles,
// around the things, and beside one another where they would else lie on each
// other. Only numbers, so that it can be asked where there is no browser.

// 0.4.5 of it: what 0.5 gives writes functions out of words as it loads, which the app's policy forbids.
import { AvoidLib } from 'libavoid-js';

import { INSET, SIDES, type Line, type Part, type Side } from './board.ts';
import type { Box, Hold, Holds, Point } from './board-routes.ts';

/** Room kept between a line and a thing: the corner before an arrow and the arrow need that much. */
const CLEAR = 16;
/** Kept still where two that are joined stand close: the arrow alone. */
const LEAST = 8;
/** Between two that go beside each other. */
const APART = 10;
/** One turn more is taken only where it saves this much of the way. */
const TURN = 50;
/** No more lines than this are given ways: it would take a second and more, on each change. */
export const MOST_WAYS = 150;

let loading: Promise<void> | null = null;
/**
 * Brings in libavoid. `engine`: where its WebAssembly is, or the bytes themselves,
 * in a page that may ask nobody for anything. Without it, outside a browser, it
 * is taken from beside the library.
 */
export function loadWays(engine?: string | Uint8Array<ArrayBuffer>): Promise<void> {
  loading ??= (typeof engine === 'object' ? given(engine) : AvoidLib.load(engine)).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}
/** libavoid only takes an address, which such a page may not fetch: for that one address the bytes are the answer. */
async function given(bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  const here = 'inkstone:libavoid.wasm';
  const real = globalThis.fetch;
  globalThis.fetch = ((at: Parameters<typeof fetch>[0], init?: RequestInit) => (at === here
    ? Promise.resolve(new Response(bytes, { headers: { 'Content-Type': 'application/wasm' } }))
    : real(at, init))) as typeof fetch;
  try {
    await AvoidLib.load(here);
  } finally {
    globalThis.fetch = real;
  }
}
export const waysReady = (): boolean => AvoidLib.avoidLib !== undefined;

const within = (a: Box, b: Box) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
const across = (side: Side) => side === 'left' || side === 'right';
/** How round the corners of a box are that says nothing of it: --radius-s. */
const CORNER = 8;
const insetOf = (box: Box) => INSET[box.kind as Part] ?? 0;

/** Where the middle of a side is, as parts of the width and the height. */
const middleOf = (box: Box, side: Side): [number, number] => {
  const inset = insetOf(box) / box.w;
  return { top: [0.5, 0], right: [1 - inset, 0.5], bottom: [0.5, 1], left: [inset, 0.5] }[side] as [number, number];
};

/**
 * How far inside its box the outline of a shape is, so far along from the middle
 * of a side (board-kinds/shapes.ts). A line that ended at the box would stop short of it.
 */
function inward(box: Box, side: Side, by: number): number {
  const [along, deep] = across(side) ? [box.h, box.w] : [box.w, box.h];
  const part = Math.min(1, Math.abs(by) / (along / 2));
  if (box.kind === 'diamond') return (part * deep) / 2;
  if (box.kind === 'oval') return ((1 - Math.sqrt(1 - part * part)) * deep) / 2;
  if (box.kind === 'box') {
    const round = Math.min(box.radius ?? CORNER, box.h / 2, box.w / 2);
    return round - Math.sqrt(Math.max(0, round ** 2 - Math.max(0, Math.abs(by) - along / 2 + round) ** 2));
  }
  if (!across(side)) return 0;
  // Its sides go to a point, 20px on.
  if (box.kind === 'hexagon') return part * 20;
  // It leans 16px from foot to head.
  if (box.kind === 'parallelogram') return ((side === 'left' ? -by : by) * 16) / box.h;
  return 0;
}

/** An end of a way, taken on from the edge of the box to the outline of what is drawn in it. */
function onOutline(at: Point, box: Box): Point {
  const inset = insetOf(box);
  const off = { top: at.y - box.y, right: box.x + box.w - inset - at.x, bottom: box.y + box.h - at.y, left: at.x - box.x - inset };
  const side = SIDES.reduce((best, one) => (Math.abs(off[one]) < Math.abs(off[best]) ? one : best));
  const by = across(side) ? at.y - box.y - box.h / 2 : at.x - box.x - box.w / 2;
  const deep = Math.round(inward(box, side, by));
  return { x: at.x + (side === 'left' ? deep : side === 'right' ? -deep : 0), y: at.y + (side === 'top' ? deep : side === 'bottom' ? -deep : 0) };
}

/** The room between two boxes, across or down; none or less where they meet. */
const gap = (a: Box, b: Box) => Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);

/** Whether a stretch goes through a box, its edges not counted. */
const through = (a: Point, b: Point, box: Box) => Math.max(a.x, b.x) > box.x + 1 && Math.min(a.x, b.x) < box.x + box.w - 1
  && Math.max(a.y, b.y) > box.y + 1 && Math.min(a.y, b.y) < box.y + box.h - 1;

/**
 * The way of each line that joins two things: the point where it leaves, its
 * turns, the point where it arrives. A side that is said of an end is kept. A
 * line that has no way here is not in what is given back: one from or to a
 * point, a frame or what others lie on, and one that nothing lets through.
 * `titles`: of the frames, which no line is to cross. `held`: where ends are to
 * take hold of a said side (board-routes.ts), so that a line that comes in there
 * does not cross the one that goes out. There and back between the same two
 * libavoid puts in order itself, and better.
 */
export function ways(lines: readonly Line[], boxes: ReadonlyMap<string, Box>, titles: readonly Box[] = [], held: ReadonlyMap<string, Holds> = new Map()): Map<string, Point[]> {
  const Avoid = AvoidLib.getInstance();
  const things = [...boxes].filter(([, box]) => box.kind !== 'frame');
  // What others lie on is a ground to them, as a frame is.
  const solid = new Map(things.filter(([, box]) => !things.some(([, other]) => other !== box && within(box, other))));
  const joins = lines.flatMap((line) => {
    const { from, to } = line;
    return typeof from === 'string' && typeof to === 'string' && from !== to && solid.has(from) && solid.has(to) ? [{ line, from, to }] : [];
  });
  // Where the room between two that are joined is less than twice what is kept, libavoid finds no way between them.
  const clear = Math.max(LEAST, Math.min(CLEAR, ...joins.map(({ from, to }) => gap(solid.get(from)!, solid.get(to)!)).filter((room) => room > 0).map((room) => Math.floor(room / 2))));
  const router = new Avoid.Router(Avoid.OrthogonalRouting);
  /** Those that are ours to give back: what the router holds goes with it. */
  const ours: unknown[] = [];
  const own = <T>(one: T): T => (ours.push(one), one);
  const obstacle = ({ x, y, w, h }: Box) => new Avoid.ShapeRef(router, own(new Avoid.Rectangle(own(new Avoid.Point(x, y)), own(new Avoid.Point(x + w, y + h)))));
  try {
    router.setRoutingParameter(Avoid.shapeBufferDistance, clear);
    router.setRoutingParameter(Avoid.idealNudgingDistance, APART);
    router.setRoutingParameter(Avoid.segmentPenalty, TURN);
    // Also where they take hold, which else is one point for all on a side.
    router.setRoutingOption(Avoid.nudgeOrthogonalSegmentsConnectedToShapes, true);
    const out: Record<Side, number> = { top: Avoid.ConnDirUp, right: Avoid.ConnDirRight, bottom: Avoid.ConnDirDown, left: Avoid.ConnDirLeft };
    const shapes = new Map([...solid].map(([id, box]) => [id, { shape: obstacle(box), box, pins: new Map<string, number>() }]));
    for (const title of titles) obstacle(title);

    /** The pins an end may take: one place or side where that is said, else whichever side makes the best way. */
    const endAt = (id: string, said?: Side, hold?: Hold) => {
      const { shape, box, pins } = shapes.get(id)!;
      const by = said && hold?.side === said ? hold.by : 0;
      const place = `${said ?? ''}${by}`;
      let pin = pins.get(place);
      if (pin === undefined) {
        pins.set(place, pin = pins.size + 1);
        // A figure is taken hold of at a hand, for its name is under it.
        for (const side of said ? [said] : box.kind === 'actor' ? (['right', 'left'] as const) : SIDES) {
          let [x, y] = middleOf(box, side);
          if (across(side)) y += by / box.h;
          else x += by / box.w;
          // Two pins on one point are more than libavoid can bear, so those for any side stand a hair off.
          const off = said ? 0 : 0.002;
          new Avoid.ShapeConnectionPin(shape, pin, x === 0.5 ? x + off : x, y === 0.5 ? y + off : y, true, 0, out[side]).setExclusive(false);
        }
      }
      return own(new Avoid.ConnEnd(shape, pin));
    };
    const between = ({ from, to }: Line) => JSON.stringify([from, to].map(String).toSorted((a, b) => a.localeCompare(b)));
    const pairs = lines.map(between);
    const joined = joins.map(({ line, from, to }) => {
      const hold = pairs.indexOf(between(line)) === pairs.lastIndexOf(between(line)) ? held.get(line.id) : undefined;
      return { id: line.id, from, to, conn: new Avoid.ConnRef(router, endAt(from, line.fromSide, hold?.from), endAt(to, line.toSide, hold?.to)) };
    });
    router.processTransaction();

    return new Map(joined.flatMap(({ id, from, to, conn }): [string, Point[]][] => {
      const route = conn.displayRoute();
      const way = Array.from({ length: route.size() }, (_, at) => ({ x: Math.round(route.get_ps(at).x), y: Math.round(route.get_ps(at).y) }));
      // Where nothing lets a line through, libavoid draws it straight across.
      const no = way.length < 2 || way.slice(1).some((to, at) => (to.x !== way[at]!.x && to.y !== way[at]!.y) || [...solid.values()].some((box) => through(way[at]!, to, box)));
      return no ? [] : [[id, [onOutline(way[0]!, boxes.get(from)!), ...way.slice(1, -1), onOutline(way.at(-1)!, boxes.get(to)!)]]];
    }));
  } finally {
    for (const one of [router, ...ours]) Avoid.destroy(one);
  }
}
