// Where things of given sizes go: by the lines between them (dagre), in rows,
// and inside the frames they belong to; which sides a line takes hold of; and
// where there is free room on a board that already has things. Numbers only.

import { graphlib, layout } from '@dagrejs/dagre';

import { fits, hand, labelSize, type Box } from '../../../widgets/src/board-routes.ts';
import type { Side } from '../../../widgets/src/board.ts';
import { lines } from './board-notes.ts';

/** Which way the things of a board or of a frame follow one another. */
export type Dir = 'TB' | 'BT' | 'LR' | 'RL' | 'grid';
export interface Thing { id: string; kind: string; w: number; h: number; parent?: string; dir?: Dir; text?: string }
export interface Link { from: string; to: string; text?: string; minlen?: number }

/** Between two that follow one another, and between two beside each other. */
export const GAP = 64;
const BESIDE = 48;
/** Inside a frame, around what it holds. */
export const PAD = 24;
/** As wide as rows of a grid get, so that an article does not have to shrink the board (board-notes.ts). */
const ROW = 900;
/** As wide as things that nothing joins get in one row of a frame. */
const LAYER = 1240;

/** How far down in a frame of this width what it holds begins: under its title. */
export const head = (text: string | undefined, width: number): number => (text?.trim() ? 24 + 20 * lines(text.trim().split('\n').slice(0, 1), width - 32) : PAD);

const bounds = (boxes: Iterable<Box>): Box => {
  const all = [...boxes];
  if (!all.length) return { x: 0, y: 0, w: 0, h: 0 };
  const [x, y] = [Math.min(...all.map((one) => one.x)), Math.min(...all.map((one) => one.y))];
  return { x, y, w: Math.max(...all.map((one) => one.x + one.w)) - x, h: Math.max(...all.map((one) => one.y + one.h)) - y };
};

/** Those joined by lines, each group in the order its first stands. */
export function joinedBy(ids: string[], links: readonly Pick<Link, 'from' | 'to'>[]): string[][] {
  const root = new Map(ids.map((id) => [id, id]));
  const of = (id: string): string => { while (root.get(id) !== id) { root.set(id, root.get(root.get(id)!)!); id = root.get(id)!; } return id; };
  for (const { from, to } of links) if (root.has(from) && root.has(to)) root.set(of(to), of(from));
  const groups = new Map<string, string[]>();
  for (const id of ids) groups.set(of(id), [...groups.get(of(id)) ?? [], id]);
  return [...groups.values()];
}

/** Rows from the left, and a heading on a row of its own. */
function grid(things: Thing[], most: number): Map<string, Box> {
  const out = new Map<string, Box>();
  const row = Math.max(most, ...things.map((one) => one.w));
  let [x, y, high] = [0, 0, 0];
  for (const one of things) {
    const alone = one.kind === 'heading';
    if (x && (alone || x + one.w > row)) [x, y, high] = [0, y + high + BESIDE, 0];
    out.set(one.id, { x, y, w: one.w, h: one.h });
    [x, high] = [alone ? row : x + one.w + BESIDE, Math.max(high, one.h)];
  }
  return out;
}

function byLines(things: Thing[], links: Link[], dir: Exclude<Dir, 'grid'>): Map<string, Box> {
  const g = new graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: dir, nodesep: BESIDE, ranksep: GAP, edgesep: 24 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const { id, w, h } of things) g.setNode(id, { width: w, height: h });
  // Long lines are long ways to lay out: with many of them, none is much longer than another.
  const longest = links.length > 60 ? 2 : 5;
  links.forEach((link, at) => {
    const [width, height] = link.text ? labelSize(link.text) : [0, 0];
    g.setEdge(link.from, link.to, { width: width ? width + 8 : 0, height, labelpos: 'c', minlen: Math.min(longest, link.minlen ?? 1) }, String(at));
  });
  // The last tidying of the order takes several times as long, and very many lines cross whatever is done.
  layout(g, links.length > 100 ? { disableOptimalOrderHeuristic: true } : undefined);
  const out = new Map(things.map(({ id, w, h }) => { const at = g.node(id); return [id, { x: at.x! - w / 2, y: at.y! - h / 2, w, h }]; }));
  // Two that are a few points out of line with one another are put in line: the line between them would have a kink.
  const [across, size] = dir === 'TB' || dir === 'BT' ? ['x', 'w'] as const : ['y', 'h'] as const;
  // Read from the start of a row, they stand as they were said, where the other way about is as good: seen in a mirror, no more lines cross.
  let said = 0;
  things.forEach((one, i) => { for (const two of things.slice(i + 1)) if (g.node(one.id).rank === g.node(two.id).rank) said += Math.sign(out.get(two.id)![across] - out.get(one.id)![across]); });
  if (said < 0) for (const box of out.values()) box[across] = -box[across] - box[size];
  const coming = new Map<string, number>();
  for (const { from, to } of links) if (from !== to) coming.set(to, (coming.get(to) ?? 0) + 1);
  const downwards = links.filter(({ from, to }) => from !== to && coming.get(to) === 1).sort((a, b) => g.node(a.from).rank! - g.node(b.from).rank!);
  for (const { from, to } of downwards) {
    const [a, b] = [out.get(from)!, out.get(to)!];
    const off = a[across] + a[size] / 2 - (b[across] + b[size] / 2);
    if (off && Math.abs(off) <= BESIDE / 2) b[across] += off;
  }
  return out;
}

/**
 * Things of one level, those joined by lines laid out together. What is not
 * joined follows in the direction of the whole; chains of their own, where that
 * is to the right, stand one below another.
 */
function flow(things: Thing[], links: Link[], dir: Exclude<Dir, 'grid'>, pitch = 0, close = false): Map<string, Box> {
  const byId = new Map(things.map((one) => [one.id, one]));
  const own = links.filter(({ from, to }) => from !== to);
  const parts = joinedBy(things.map((one) => one.id), own).map((ids) => {
    const members = ids.map((id) => byId.get(id)!);
    const inside = new Set(ids);
    const boxes = members.length === 1 ? new Map([[ids[0]!, { x: 0, y: 0, w: members[0]!.w, h: members[0]!.h }]]) : byLines(members, own.filter(({ from }) => inside.has(from)), dir);
    return { boxes, around: bounds(boxes.values()) };
  });
  const across = (dir === 'LR' || dir === 'RL') && parts.every(({ boxes }) => boxes.size === 1);
  if (across && dir === 'RL') parts.reverse();
  // Frames in a row stand on one line at the top; other things by their middles.
  const framed = things.some((one) => one.kind === 'frame');
  const down = dir === 'TB' || dir === 'BT';
  const widest = Math.max(0, ...parts.map(({ around }) => around.w));
  const tallest = Math.max(0, ...parts.map(({ around }) => around.h));
  const out = new Map<string, Box>();
  // What only stands in a frame, one under another, reads as one list, and not as steps.
  const between = close && down && parts.every(({ boxes }) => boxes.size === 1) ? PAD : GAP;
  let at = 0;
  for (const { boxes, around } of parts) {
    // Each in a stretch of its own, all as long as they are in the layers it belongs to.
    const [long, gap] = pitch ? [pitch, 0] : [across ? around.w : around.h, between];
    const start = at + (pitch ? (pitch - (across ? around.w : around.h)) / 2 : 0);
    // A heading begins where what it is over begins.
    const over = parts.length > 1 && boxes.size === 1 && byId.get([...boxes.keys()][0]!)!.kind === 'heading';
    const [left, top] = across ? [start, framed ? 0 : (tallest - around.h) / 2] : [down && !over ? (widest - around.w) / 2 : 0, start];
    for (const [id, box] of boxes) out.set(id, { ...box, x: box.x - around.x + left, y: box.y - around.y + top });
    at += long + gap;
  }
  return out;
}

/** Frames that follow one another, none beside another, are as broad as each other and in line. */
function evened(boxes: Map<string, Box>, members: Thing[], dir: Exclude<Dir, 'grid'>): void {
  const frames = members.filter((one) => one.kind === 'frame').map((one) => ({ id: one.id, box: boxes.get(one.id)! }));
  const [across, broad, along, long] = dir === 'TB' || dir === 'BT' ? ['x', 'w', 'y', 'h'] as const : ['y', 'h', 'x', 'w'] as const;
  const parted = (a: Box, b: Box) => a[along] + a[long] <= b[along] || b[along] + b[long] <= a[along];
  if (frames.length < 2 || frames.some(({ box }, at) => frames.slice(at + 1).some((other) => !parted(box, other.box)))) return;
  const most = Math.max(...frames.map(({ box }) => box[broad]));
  const middle = frames.reduce((sum, { box }) => sum + box[across] + box[broad] / 2, 0) / frames.length;
  const next = frames.map(({ id, box }) => ({ id, box: { ...box, [across]: middle - most / 2, [broad]: most } }));
  const framed = new Set(frames.map(({ id }) => id));
  const others = [...boxes].filter(([id]) => !framed.has(id)).map(([, box]) => box);
  if (next.some(({ box }) => others.some((other) => near(box, other, 0)))) return;
  for (const { id, box } of next) boxes.set(id, box);
}

/**
 * All of them from the corner 0, 0. A frame is as large as what it holds asks,
 * and at least as large as it says. Lines reach across frames: between two
 * levels, each end counts as the frame there that holds it.
 */
export function layOut(things: readonly Thing[], links: readonly Link[], root?: Dir): Map<string, Box> {
  // What is said to be in itself, through others or not, is taken out there, or the walks up would not end.
  const parents = new Map(things.map((one) => [one.id, one.parent]));
  for (const { id } of things) {
    const seen = new Set([id]);
    for (let up = parents.get(id); up !== undefined; up = parents.get(up)) {
      if (seen.has(up)) { parents.delete(id); break; }
      seen.add(up);
    }
  }
  const held = things.map((one) => ({ ...one, parent: parents.get(one.id) }));
  const byId = new Map(held.map((one) => [one.id, one]));
  const inside = new Map<string | undefined, Thing[]>();
  for (const one of held) inside.set(one.parent, [...inside.get(one.parent) ?? [], { ...one }]);
  /** Of what an end is in, the one that lies right in `level`. */
  const at = (id: string, level: string | undefined): string | null => {
    for (let one = byId.get(id); one; one = one.parent === undefined ? undefined : byId.get(one.parent)) if (one.parent === level) return one.id;
    return null;
  };
  const between = (level: string | undefined): Link[] => links.flatMap((link) => {
    const [from, to] = [at(link.from, level), at(link.to, level)];
    return from && to && from !== to ? [{ ...link, from, to }] : [];
  });

  const places = new Map<string | undefined, Map<string, Box>>();
  /** The layers: frames whose things stand in one row, or one column, across the way the frames follow. */
  const layers = new Map<string, 'x' | 'y'>();
  const pitches = new Map<string, number>();
  function level(of: string | undefined, dir: Dir): { w: number; h: number } {
    const members = inside.get(of) ?? [];
    for (const member of members) {
      if (!inside.has(member.id)) continue;
      const joined = between(member.id).length > 0;
      // What nothing in a frame joins stands beside each other, across the way the frames follow: a layer of a drawing in layers.
      const own = inside.get(member.id)!;
      const beside: Dir = dir === 'LR' || dir === 'RL' ? 'TB' : dir === 'grid' ? 'grid' : own.reduce((sum, one) => sum + one.w + BESIDE, -BESIDE) <= LAYER ? 'LR' : 'grid';
      const next: Dir = member.dir ?? (joined ? (dir === 'grid' ? 'TB' : dir) : beside);
      if (!member.dir && !joined && next !== 'grid' && own.length > 1 && own.every((one) => one.kind !== 'frame')) layers.set(member.id, next === 'LR' ? 'x' : 'y');
      const held = level(member.id, next);
      const wide = Math.max(member.w, held.w + 2 * PAD, Math.min(360, member.text ? 32 + 8 * member.text.split('\n')[0]!.length : 0));
      Object.assign(member, { w: wide, h: Math.max(member.h, head(member.text, wide) + held.h + PAD) });
    }
    const boxes = !members.length ? new Map<string, Box>() : dir === 'grid' ? grid(members, of === undefined ? ROW : ROW - 2 * PAD) : flow(members, between(of), dir, of === undefined ? 0 : pitches.get(of), of !== undefined);
    if (dir !== 'grid') evened(boxes, members, dir);
    places.set(of, boxes);
    const around = bounds(boxes.values());
    return { w: around.w, h: around.h };
  }
  const whole = root ?? (links.some(({ from, to }) => from !== to) ? 'TB' : 'grid');
  level(undefined, whole);

  const out = new Map<string, Box>();
  /** What each frame holds is set out from its corner, in the middle of its width. */
  function settle(of: string | undefined, x: number, y: number): void {
    for (const [id, box] of places.get(of) ?? []) {
      const whole = { ...box, x: Math.round(x + box.x), y: Math.round(y + box.y) };
      out.set(id, whole);
      if (!inside.has(id)) continue;
      const held = bounds(places.get(id)!.values());
      settle(id, whole.x + (whole.w - held.w) / 2 - held.x, whole.y + head(byId.get(id)!.text, whole.w) - held.y);
    }
  }
  const begin = () => { const { x, y } = bounds(places.get(undefined)!.values()); settle(undefined, -x, -y); };
  begin();
  if (layers.size && inLayers(byId, links, inside, layers, pitches, out)) {
    level(undefined, whole);
    begin();
  }
  return out;
}

/**
 * Puts what stands in each layer in the order of what it is joined to in the
 * layers before it, where fewer lines cross then, and has layers of as many
 * things stand in the same columns. Whether anything is to be laid out again.
 */
function inLayers(byId: ReadonlyMap<string, Thing>, links: readonly Link[], inside: Map<string | undefined, Thing[]>, layers: ReadonlyMap<string, 'x' | 'y'>, pitches: Map<string, number>, out: ReadonlyMap<string, Box>): boolean {
  let again = false;
  const place = new Map([...out].map(([id, box]) => [id, { x: box.x + box.w / 2, y: box.y + box.h / 2 }]));
  const joins = new Map<string, string[]>();
  for (const { from, to } of links) for (const [a, b] of [[from, to], [to, from]] as const) joins.set(a, [...joins.get(a) ?? [], b]);
  const order = [...layers].map(([id, axis]) => ({ id, axis, on: axis === 'x' ? out.get(id)!.y : out.get(id)!.x })).sort((a, b) => a.on - b.on);
  for (const { id, axis, on } of order) {
    const members = inside.get(id)!;
    const before = new Map(members.map((one) => [one.id, (joins.get(one.id) ?? [])
      .filter((other) => byId.get(other)?.parent !== id && place.has(other) && place.get(other)![axis === 'x' ? 'y' : 'x'] < on).map((other) => place.get(other)![axis])]));
    const mean = (one: Thing) => { const all = before.get(one.id)!; return all.reduce((sum, at) => sum + at, 0) / all.length; };
    const crossings = (list: Thing[]) => list.reduce((sum, a, i) => sum + list.slice(i + 1).reduce((so, b) => so + before.get(a.id)!.reduce((n, at) => n + before.get(b.id)!.filter((to) => to < at).length, 0), 0), 0);
    // What is joined to nothing before it keeps its place.
    const joined = members.filter((one) => before.get(one.id)!.length).toSorted((a, b) => mean(a) - mean(b));
    const next = members.map((one) => (before.get(one.id)!.length ? joined.shift()! : one));
    if (crossings(next) >= crossings(members)) continue;
    const stands = members.map((one) => place.get(one.id)![axis]);
    next.forEach((one, at) => { place.get(one.id)![axis] = stands[at]!; });
    inside.set(id, next);
    again = true;
  }
  const alike = Map.groupBy(layers, ([id, axis]) => JSON.stringify([byId.get(id)!.parent, axis, inside.get(id)!.length]));
  for (const group of alike.values()) {
    const sizes = group.flatMap(([id, axis]) => inside.get(id)!.map((one) => (axis === 'x' ? one.w : one.h)));
    if (group.length < 2 || sizes.every((size) => size === sizes[0])) continue;
    for (const [id] of group) pitches.set(id, Math.max(...sizes) + GAP);
    again = true;
  }
  return again;
}

// --- Lines ----------------------------------------------------------------------------------------

type Point = [number, number];
/** How far a line goes out before it turns. */
const OUT = 24;

/** The corners of the way in right angles from one side to another, about as it is drawn (board-draw.ts). */
export function way(from: Box, a: Side, to: Box, b: Side): Point[] {
  const [{ x: ax, y: ay }, { x: bx, y: by }] = [hand(from, a), hand(to, b)];
  const [start, end]: [Point, Point] = [[ax, ay], [bx, by]];
  const vertical = (side: Side) => side === 'top' || side === 'bottom';
  if (a === b) {
    if (vertical(a)) {
      const y = a === 'top' ? Math.min(from.y, to.y) - OUT : Math.max(from.y + from.h, to.y + to.h) + OUT;
      return [start, [start[0], y], [end[0], y], end];
    }
    const x = a === 'left' ? Math.min(from.x, to.x) - OUT : Math.max(from.x + from.w, to.x + to.w) + OUT;
    return [start, [x, start[1]], [x, end[1]], end];
  }
  if (vertical(a) && vertical(b)) {
    const y = (start[1] + end[1]) / 2;
    return [start, [start[0], y], [end[0], y], end];
  }
  if (!vertical(a) && !vertical(b)) {
    const x = (start[0] + end[0]) / 2;
    return [start, [x, start[1]], [x, end[1]], end];
  }
  return vertical(a) ? [start, [start[0], end[1]], end] : [start, [end[0], start[1]], end];
}

/** Whether a stretch of such a way goes through the inside of a box. */
const through = ([x1, y1]: Point, [x2, y2]: Point, { x, y, w, h }: Box): boolean =>
  Math.max(x1, x2) > x + 1 && Math.min(x1, x2) < x + w - 1 && Math.max(y1, y2) > y + 1 && Math.min(y1, y2) < y + h - 1;
export const crosses = (path: Point[], boxes: readonly Box[]): boolean => path.slice(1).some((point, at) => boxes.some((box) => through(path[at]!, point, box)));

const FACING: Record<'TB' | 'BT' | 'LR' | 'RL', [Side, Side]> = { TB: ['bottom', 'top'], BT: ['top', 'bottom'], LR: ['right', 'left'], RL: ['left', 'right'] };

/**
 * By which sides a line between two should leave and arrive: on with the flow,
 * or else round by a flank, the first way that goes through nothing. `others`:
 * everything else that is not a frame. `taken`: ways between the two that other
 * lines go already. Of the ways that are clear, the first that `better` takes,
 * where it takes one. Null where none is clear, and the drawing finds its own.
 */
export function sidesOf(from: Box, to: Box, others: readonly Box[], dir: Dir, taken: ReadonlySet<string>, better: (a: Side, b: Side, path: Point[]) => boolean = () => true): [Side, Side] | null {
  const [across, up] = [to.x + to.w / 2 - from.x - from.w / 2, to.y + to.h / 2 - from.y - from.h / 2];
  const flows: Exclude<Dir, 'grid'> = dir !== 'grid' ? dir : Math.abs(up) > Math.abs(across) ? 'TB' : 'LR';
  const vertical = flows === 'TB' || flows === 'BT';
  const on = { TB: to.y >= from.y + from.h, BT: to.y + to.h <= from.y, LR: to.x >= from.x + from.w, RL: to.x + to.w <= from.x }[flows];
  const beside: [Side, Side] = vertical ? (across > 0 ? ['right', 'left'] : ['left', 'right']) : (up > 0 ? ['bottom', 'top'] : ['top', 'bottom']);
  const flanks: [Side, Side][] = vertical ? [['right', 'right'], ['left', 'left']] : [['bottom', 'bottom'], ['top', 'top']];
  if (vertical ? across < 0 : up < 0) flanks.reverse();
  const level = vertical ? from.y < to.y + to.h && to.y < from.y + from.h : from.x < to.x + to.w && to.x < from.x + from.w;
  const tries: [Side, Side][] = on ? [FACING[flows], ...flanks] : level ? [beside, ...flanks] : [...flanks, beside];
  // Side on where the two stand apart across the flow, as out of a decision.
  if (on && (vertical ? Math.abs(across) > (from.w + to.w) / 2 : Math.abs(up) > (from.h + to.h) / 2)) {
    tries.splice(1, 0, vertical ? [across > 0 ? 'right' : 'left', flows === 'TB' ? 'top' : 'bottom'] : [up > 0 ? 'bottom' : 'top', flows === 'LR' ? 'left' : 'right']);
  }
  // And with one corner, from the side of one to the top or bottom of the other, or the other way about.
  const [right, down] = [across > 0, up > 0];
  tries.push([right ? 'right' : 'left', down ? 'top' : 'bottom'], [down ? 'bottom' : 'top', right ? 'left' : 'right']);
  const all = [...others, from, to];
  const clear = tries.filter(([a, b]) => !taken.has(`${a} ${b}`) && fits(from, to, a, b) && !crosses(way(from, a, to, b), all));
  const fine = clear.map((sides) => ({ sides, path: way(from, sides[0], to, sides[1]) })).filter(({ sides: [a, b], path }) => better(a, b, path));
  // On with the flow where that will do, and else the shortest there is, a corner counting as some way.
  const length = (path: Point[]) => path.slice(1).reduce((sum, [x, y], at) => sum + Math.abs(x - path[at]![0]) + Math.abs(y - path[at]![1]), 60 * (path.length - 2));
  return (fine[0]?.sides === tries[0] ? tries[0] : fine.sort((a, b) => length(a.path) - length(b.path))[0]?.sides) ?? clear[0] ?? null;
}

/** Whether two ways run on one another for so long that they read as one line. `against`: only where they go opposite ways. */
export function along(one: readonly Point[], two: readonly Point[], against: boolean): boolean {
  return one.slice(1).some((b, i) => {
    const a = one[i]!;
    return two.slice(1).some((d, j) => {
      const c = two[j]!;
      // Both upright or both level, 0 for across and 1 for up, at the same place, and for some length together.
      return [0, 1].some((way) => {
        const flat = 1 - way;
        if (Math.abs(a[flat]! - b[flat]!) > 1 || Math.abs(c[flat]! - d[flat]!) > 1 || Math.abs(a[flat]! - c[flat]!) > 6) return false;
        const shared = Math.min(Math.max(a[way]!, b[way]!), Math.max(c[way]!, d[way]!)) - Math.max(Math.min(a[way]!, b[way]!), Math.min(c[way]!, d[way]!));
        return shared > 24 && (!against || (b[way]! - a[way]!) * (d[way]! - c[way]!) < 0);
      });
    });
  });
}
// --- Free room ------------------------------------------------------------------------------------

export const near = (a: Box, b: Box, gap: number): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** Of what is in the way, as many as are looked around, the nearest first. */
const AROUND = 40;

/**
 * The free place for something so large that is nearest to where it is wanted,
 * `gap` away from all that is there, and against the flow only for want of
 * room. Inside `within` where that is given. Null where there is none.
 */
export function room(size: { w: number; h: number }, want: { x: number; y: number }, there: readonly Box[], gap: number, dir: Dir, within?: Box): { x: number; y: number } | null {
  const by = [...there].sort((a, b) => Math.hypot(a.x + a.w / 2 - want.x, a.y + a.h / 2 - want.y) - Math.hypot(b.x + b.w / 2 - want.x, b.y + b.h / 2 - want.y)).slice(0, AROUND);
  const xs = [want.x, ...by.flatMap((one) => [one.x + one.w + gap, one.x - size.w - gap, one.x]), ...(within ? [within.x, within.x + within.w - size.w] : [])];
  const ys = [want.y, ...by.flatMap((one) => [one.y + one.h + gap, one.y - size.h - gap, one.y]), ...(within ? [within.y, within.y + within.h - size.h] : [])];
  const cost = (x: number, y: number) => {
    const [across, up] = [x - want.x, y - want.y];
    const back = { TB: -up, BT: up, LR: -across, RL: across, grid: -up }[dir];
    return Math.hypot(across, up) + Math.max(0, back) * 2;
  };
  const tries = [...new Set(xs.map(Math.round))].flatMap((x) => [...new Set(ys.map(Math.round))].map((y) => ({ x, y, cost: cost(x, y) }))).sort((a, b) => a.cost - b.cost);
  const found = tries.find(({ x, y }) => {
    if (within && (x < within.x || y < within.y || x + size.w > within.x + within.w || y + size.h > within.y + within.h)) return false;
    const box = { x, y, w: size.w, h: size.h };
    return !there.some((one) => near(box, one, gap - 1));
  });
  return found ? { x: found.x, y: found.y } : null;
}
