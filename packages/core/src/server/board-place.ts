// An agent cannot see how tall words make a box, so it need not say where
// anything goes. What it writes on a board without "x" and "y" is given them
// here, before it is stored as any other item: sizes from the words, places by
// the lines and the frames. What already has a place keeps it, and what is new
// goes near what it joins, where there is room; all of it is laid out anew only
// where the agent asks for that outright, with "arrange".

import { boardFrom, FAR, isBoard, LAYOUTS, MOST, sizeOf, type Board, type Item, type Layout, type Line, type Node, type Side } from '../../../widgets/src/board.ts';
import { facing, fits, labelSize, type Box } from '../../../widgets/src/board-routes.ts';
import { along, GAP, head, joinedBy, layOut, near, PAD, room, sidesOf, way, type Dir, type Link, type Thing } from './board-layout.ts';
import { flowchart, type Flowchart } from './board-mermaid.ts';
import { boardSaid, larger, long, standing } from './board-notes.ts';
import { sized } from './board-size.ts';
import { pieces } from './board-svg.ts';
import { Mistake } from './mistake.ts';

type Said = Record<string, unknown>;
const plain = (value: unknown): value is Said => typeof value === 'object' && value !== null && !Array.isArray(value);
const DIR: Record<Layout, Dir> = { down: 'TB', right: 'LR', grid: 'grid' };
/** Between something new and what was there. */
const APART = 48;
/** With more lines than this, laying out by them holds up everybody else of the server: they are set out in rows instead. */
const MOST_LINES = 200;
/** As many groups of new things as are each put near what they join. What is more goes in together, frame by frame. */
const MOST_APART = 40;
/** And never more places than this are looked for in one change. */
const MOST_GROUPS = 200;

/**
 * A change, or a new board, with its flowchart taken apart into items. What
 * is said of an item by its id goes on what the flowchart says of it.
 */
export function spelled(given: unknown, before: Board | null): { said: unknown; chart: Flowchart | null; notes?: string[] } {
  if (plain(given) && given.svg !== undefined) {
    const { svg, ...rest } = given;
    const { items = [] } = rest;
    if (typeof svg !== 'string') throw new Mistake('"svg" is a string: a picture in SVG.');
    if (!Array.isArray(items)) return { said: given, chart: null };
    const taken = new Set([...before?.items ?? [], ...items.filter(plain)].map((item) => String(item.id)));
    // Under what is there.
    const foot = Math.max(-GAP, ...(before?.items ?? []).filter((item): item is Node => item.kind !== 'line').map((item) => standing(item)).map((box) => box.y + box.h));
    const drawn = pieces(svg, { y: foot + GAP, taken });
    const { notes, items: own } = drawn;
    const next = spelled({ ...rest, items: [...own, ...items] }, before);
    return { ...next, notes: [...notes, ...next.notes ?? []] };
  }
  const said = given;
  if (!plain(said) || said.mermaid === undefined) return { said, chart: null };
  if (typeof said.mermaid !== 'string') throw new Mistake('"mermaid" is a string: a flowchart.');
  const { items = [] } = said;
  if (!Array.isArray(items)) return { said, chart: null };
  const chart = flowchart(said.mermaid, before);
  const own = new Map(items.filter(plain).map((item) => [item.id, item]));
  const drawn = chart.items.map((item) => { if (item.gone) return item; const more = own.get(item.id); own.delete(item.id); return { ...item, ...more }; });
  const { mermaid: _, ...rest } = said;
  return { said: { ...rest, items: [...drawn, ...items.filter((item) => !plain(item) || own.has(item.id))] }, chart };
}

/** One thing as it will be: what was there, with what is said of it now. */
interface One { id: string; now: Said; was: Item | null; in?: string; layout?: Layout }

const isNode = ({ now }: One) => typeof now.kind === 'string' && now.kind !== 'line';
const hasPlace = ({ now }: One) => now.x !== undefined || now.y !== undefined;
const boxOf = ({ now }: One, parts: Board['parts']): Box => {
  const [wide, high] = sizeOf(String(now.kind), parts);
  const { x = 0, y = 0, w = wide, h = high, text, fontSize } = now as Partial<Node>;
  return standing({ id: '', kind: String(now.kind), x: Number(x), y: Number(y), w: Number(w), h: Number(h), ...(typeof text === 'string' ? { text } : {}), ...(typeof fontSize === 'number' ? { fontSize } : {}) });
};
const named = (ids: string[]) => `${ids.slice(0, 5).map((id) => `"${id}"`).join(', ')}${ids.length > 5 ? ` and ${ids.length - 5} more` : ''}`;
const covers = (a: Box, b: Box) => a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;
const around = (boxes: Box[]): Box => {
  const [x, y] = [Math.min(...boxes.map((one) => one.x)), Math.min(...boxes.map((one) => one.y))];
  return { x, y, w: Math.max(...boxes.map((one) => one.x + one.w)) - x, h: Math.max(...boxes.map((one) => one.y + one.h)) - y };
};

/** Which way the lines of a board mostly go, where it has any. */
function goes(board: Board | null): Dir | undefined {
  const boxes = new Map((board?.items ?? []).flatMap((item) => (item.kind === 'line' ? [] : [[item.id, item as Node] as const])));
  let [along, down] = [0, 0];
  for (const item of board?.items ?? []) {
    if (item.kind !== 'line') continue;
    const [a, b] = [(item as Line).from, (item as Line).to].map((end) => (typeof end === 'string' ? boxes.get(end) : undefined));
    if (!a || !b) continue;
    if (Math.abs(b.x + b.w / 2 - a.x - a.w / 2) > Math.abs(b.y + b.h / 2 - a.y - a.h / 2)) along += 1;
    else down += 1;
  }
  return along || down ? (along > down ? 'LR' : 'TB') : undefined;
}

/** The items as they will be once this is said, and what is wrong with where it says they are. */
function after(items: unknown[], before: Board | null): Map<string, One> {
  const all = new Map<string, One>((before?.items ?? []).map((item) => [item.id, { id: item.id, now: { ...item }, was: item }]));
  for (const said of items) {
    if (!plain(said) || typeof said.id !== 'string' || !said.id) continue;
    if (said.gone === true) { all.delete(said.id); continue; }
    const { in: within, layout, ...rest } = said;
    const one = all.get(said.id) ?? { id: said.id, now: {}, was: null };
    one.now = Object.fromEntries(Object.entries({ ...one.now, ...rest }).filter(([, value]) => value !== null));
    if (within !== undefined && within !== null) {
      if (typeof within !== 'string') throw new Mistake(`Item "${one.id}": "in" is the id of a frame.`);
      one.in = within;
    }
    if (layout !== undefined && layout !== null) {
      if (!(LAYOUTS as readonly unknown[]).includes(layout)) throw new Mistake(`Item "${one.id}": "layout" is one of ${LAYOUTS.join(', ')}.`);
      one.layout = layout as Layout;
    }
    all.set(one.id, one);
  }
  for (const one of all.values()) {
    if (one.layout && one.now.kind !== 'frame') throw new Mistake(`Item "${one.id}": only a frame, or the board, has a "layout".`);
    if (one.in === undefined) continue;
    if (one.now.kind === 'line') throw new Mistake(`Line "${one.id}": a line is in no frame.`);
    if (all.get(one.in)?.now.kind !== 'frame') throw new Mistake(`Item "${one.id}": "in" names a frame, and "${one.in}" is none.`);
    const seen = new Set([one.id]);
    for (let up: One | undefined = all.get(one.in); up; up = up.in === undefined ? undefined : all.get(up.in)) {
      if (seen.has(up.id)) throw new Mistake(`Item "${one.id}": frames cannot be in each other.`);
      seen.add(up.id);
    }
  }
  return all;
}

/** A thing as the layout takes it: with the size its words ask for. */
function thing(one: One, parts: Board['parts'], held: boolean, dir: Dir | undefined, within: string | undefined): Thing {
  const { kind, text, w, h, fontSize } = one.now as Partial<Node>;
  const words = typeof text === 'string' ? text : '';
  const given = { ...(typeof w === 'number' ? { w } : {}), ...(typeof h === 'number' ? { h } : {}) };
  // A frame with things in it is as large as they ask.
  const size = kind === 'frame' && held ? { w: given.w ?? 0, h: given.h ?? 0 } : sized(String(kind), words, parts, given, larger(fontSize));
  const own = one.layout ? DIR[one.layout] : dir;
  return { id: one.id, kind: String(kind), ...size, ...(words ? { text: words } : {}), ...(within === undefined ? {} : { parent: within }), ...(own ? { dir: own } : {}) };
}

interface Plan {
  all: Map<string, One>;
  parts: Board['parts'];
  links: Link[];
  dir: Dir | undefined;
  dirs: Map<string, Dir>;
  /** What is changed on each, over what was said of it. */
  set: Map<string, Said>;
  notes: string[];
  /** New frames that are not drawn after all. */
  left: Set<string>;
}
const give = (plan: Plan, id: string, more: Said) => {
  plan.set.set(id, { ...plan.set.get(id), ...more });
  Object.assign(plan.all.get(id)!.now, more);
};

/** The frame that lies most closely around a thing, of those on the board that `may` hold it. */
function framing(one: One, nodes: One[], parts: Board['parts'], may: (id: string) => boolean): string | undefined {
  const box = boxOf(one, parts);
  const size = ({ w, h }: Box) => w * h;
  return nodes.filter((other) => other !== one && other.now.kind === 'frame' && may(other.id) && covers(boxOf(other, parts), box) && size(boxOf(other, parts)) > size(box))
    .sort((a, b) => size(boxOf(a, parts)) - size(boxOf(b, parts)))[0]?.id;
}

/** All of the board laid out: a new one, or one that is to be arranged again, which keeps its corner. */
function whole(plan: Plan, nodes: One[], arrange: boolean): void {
  const { all, parts } = plan;
  const old = nodes.filter((one) => one.was && one.was.kind !== 'line');
  const corner = old.length ? around(old.map((one) => boxOf(one, parts))) : { x: 0, y: 0 };
  /** Which frame each is in, by what is said first: where it stands does not put a frame into one that is said to be in it. */
  const within = new Map(nodes.flatMap((one) => (one.in === undefined ? [] : [[one.id, one.in] as const])));
  const holds = (outer: string, id: string) => { for (let up: string | undefined = id; up !== undefined; up = within.get(up)) if (up === outer) return true; return false; };
  /** What was put wholly on another, as a tag on a card, goes with it. */
  const on = new Map<string, { id: string; dx: number; dy: number }>();
  for (const one of nodes) {
    const frame = one.in ?? (arrange && one.was ? framing(one, nodes, parts, (id) => !holds(one.id, id)) : undefined);
    if (frame !== undefined) within.set(one.id, frame);
    if (!arrange || !one.was || one.now.kind === 'frame' || one.in !== undefined) continue;
    const box = boxOf(one, parts);
    const under = old.find((other) => other !== one && other.now.kind !== 'frame' && !on.has(other.id) && covers(boxOf(other, parts), box) && !covers(box, boxOf(other, parts)));
    if (under) on.set(one.id, { id: under.id, dx: box.x - boxOf(under, parts).x, dy: box.y - boxOf(under, parts).y });
  }
  const laid = nodes.filter((one) => !on.has(one.id));
  const held = new Set(within.values());
  // What stood side by side in a frame, or one above the other, does so again.
  for (const id of arrange ? held : []) {
    if (plan.dirs.has(id) || !all.get(id)!.was) continue;
    const boxes = laid.filter((one) => within.get(one.id) === id && one.was).map((one) => boxOf(one, parts));
    const inLine = (at: 'x' | 'y', size: 'w' | 'h') => boxes.length > 1 && boxes.toSorted((a, b) => a[at] - b[at]).every((box, i, list) => !i || box[at] >= list[i - 1]![at] + list[i - 1]![size]);
    if (inLine('x', 'w')) plan.dirs.set(id, 'LR');
    else if (inLine('y', 'h')) plan.dirs.set(id, 'TB');
  }
  const things = laid.map((one) => {
    const own = thing(one, parts, held.has(one.id), plan.dirs.get(one.id), within.get(one.id));
    // A frame that is there is made as large as it now needs to be, smaller too.
    return arrange && one.now.kind === 'frame' && held.has(one.id) ? { ...own, w: 0, h: 0 } : own;
  });
  // As it is laid out, so do its lines go on.
  plan.dir ??= plan.links.some(({ from, to }) => from !== to) ? 'TB' : 'grid';
  const boxes = layOut(things, plan.links, plan.dir);
  for (const one of laid) {
    const box = boxes.get(one.id)!;
    give(plan, one.id, { x: box.x + Math.round(corner.x), y: box.y + Math.round(corner.y), w: box.w, h: box.h });
  }
  // What it lies on may lie on something itself, and has to have gone there first.
  const given = new Set<string>();
  const follow = (id: string) => {
    const at = on.get(id);
    if (!at || given.has(id)) return;
    given.add(id);
    follow(at.id);
    const { x, y } = all.get(at.id)!.now as unknown as Node;
    give(plan, id, { x: x + at.dx, y: y + at.dy });
  };
  for (const id of on.keys()) follow(id);
}

/**
 * A new frame for things that all stand on the board already is drawn around
 * them where they stand, if that takes in nothing else. Else it is left out,
 * and said to be: an empty frame beside them would say nothing.
 */
function framed(plan: Plan, nodes: One[], fresh: One[], placed: Map<string, One>, there: Map<string, Box>): void {
  const { all, links } = plan;
  const coming = new Set(fresh.map((one) => one.id));
  const depth = (one: One): number => (one.in === undefined ? 0 : 1 + depth(all.get(one.in)!));
  /** The inner ones first, so that what holds them finds them there. */
  for (const frame of fresh.filter((one) => one.now.kind === 'frame').sort((a, b) => depth(b) - depth(a))) {
    const members = nodes.filter((one) => one.in === frame.id);
    if (!members.length || members.some((one) => !placed.has(one.id))) continue;
    const held = around(members.map((one) => there.get(one.id)!));
    const name = String(frame.now.text ?? '');
    const w = Math.max(held.w + 2 * PAD, name ? Math.min(360, 32 + long(name.split('\n')[0]!)) : 0);
    const title = head(name, w);
    const box = { x: Math.round(held.x - (w - held.w) / 2), y: Math.round(held.y - title), w: Math.ceil(w), h: Math.ceil(held.h + title + PAD) };
    const clean = [...there].every(([id, other]) => !near(box, other, 0)
      || members.some((one) => one.id === id || covers(there.get(one.id)!, other))
      || (placed.get(id)!.now.kind === 'frame' && covers(other, box)));
    coming.delete(frame.id);
    fresh.splice(fresh.indexOf(frame), 1);
    if (clean) {
      give(plan, frame.id, box);
      placed.set(frame.id, frame);
      there.set(frame.id, box);
    } else if (links.some(({ from, to }) => from === frame.id || to === frame.id)) {
      fresh.push(frame);
      coming.add(frame.id);
    } else {
      plan.left.add(frame.id);
      plan.notes.push(`Frame "${frame.id}" is not drawn: the things for it do not stand together. "arrange":true with it lays all out in their frames.`);
    }
  }
}

/** Where the lines that are there run, as thin boxes: nothing new is put on one, or right beside it. */
function running(plan: Plan, there: Map<string, Box>): Box[] {
  return [...plan.all.values()].flatMap(({ now, was }) => {
    if (!was || now.kind !== 'line' || typeof now.from !== 'string' || typeof now.to !== 'string') return [];
    const [a, b] = [there.get(now.from), there.get(now.to)];
    const ends = a && b ? sidesFor(now, a, b) : null;
    if (!ends) return [];
    const path = way(a!, ends[0], b!, ends[1]);
    return path.slice(1).map(([x, y], i) => {
      const [px, py] = path[i]!;
      return { x: Math.min(x, px) - 4, y: Math.min(y, py) - 4, w: Math.abs(x - px) + 8, h: Math.abs(y - py) + 8 };
    });
  });
}
const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
/** By which sides a line goes: what is said of it, or what faces. */
function sidesFor({ fromSide, toSide }: Said, a: Box, b: Box): [Side, Side] | null {
  const side = facing(a, b);
  const from = (fromSide as Side | undefined) ?? side;
  const to = (toSide as Side | undefined) ?? (side && OPPOSITE[side]);
  return from && to ? [from, to] : null;
}

/** New things on a board that has some: each group of them that belongs together, near what it joins, where there is room. */
function beside(plan: Plan, nodes: One[], fresh: One[]): void {
  const { all, parts, links } = plan;
  const placed = new Map(nodes.filter(hasPlace).map((one) => [one.id, one]));
  const there = new Map([...placed].map(([id, one]) => [id, boxOf(one, parts)]));
  framed(plan, nodes, fresh, placed, there);
  const coming = new Set(fresh.map((one) => one.id));
  /** The frame that is there which a new thing goes into, through new frames. */
  const host = (one: One): string | undefined => {
    for (let up = one.in; up !== undefined; up = all.get(up)!.in) if (!coming.has(up)) return up;
    return undefined;
  };
  const joined = fresh.flatMap((one) => (one.in !== undefined && coming.has(one.in) ? [{ from: one.in, to: one.id }] : []));
  const same = links.filter(({ from, to }) => coming.has(from) && coming.has(to) && host(all.get(from)!) === host(all.get(to)!));
  let groups = joinedBy(fresh.map((one) => one.id), [...joined, ...same]);
  // Those that no line joins to anything, there or coming, go in together: one block to a frame.
  const loose = new Map<string | undefined, string[]>();
  const together = (ids: string[]) => {
    const at = host(all.get(ids[0]!)!);
    const list = loose.get(at);
    if (list) for (const id of ids) list.push(id);
    else loose.set(at, [...ids]);
  };
  const tiedUp = new Set(links.flatMap(({ from, to }) => (coming.has(from) === coming.has(to) ? [] : [from, to])));
  for (const { from, to } of links) if (coming.has(from) && coming.has(to) && host(all.get(from)!) !== host(all.get(to)!)) tiedUp.add(from).add(to);
  groups = groups.filter((ids) => {
    if (ids.some((id) => tiedUp.has(id))) return true;
    together(ids);
    return false;
  });
  if (groups.length > MOST_APART) for (const ids of groups.splice(MOST_APART)) together(ids);
  groups.push(...loose.values());
  if (groups.length > MOST_GROUPS) throw new Mistake('Too much is added at once beside what is there: add less at a time, or say "arrange":true.');
  const runs = running(plan, there);

  while (groups.length) {
    const into = (inside: Set<string>) => links.find(({ from, to }) => placed.has(from) && inside.has(to));
    const out = (inside: Set<string>) => links.find(({ from, to }) => placed.has(to) && inside.has(from));
    const at = Math.max(0, groups.findIndex((one) => { const set = new Set(one); return into(set) || out(set); }));
    const [ids] = groups.splice(at, 1) as [string[]];
    const inside = new Set(ids);
    const members = ids.map((id) => all.get(id)!);
    let frame = host(members[0]!);
    const dir = (frame === undefined ? undefined : plan.dirs.get(frame)) ?? plan.dir ?? 'TB';
    const held = new Set(members.flatMap((one) => (one.in === undefined ? [] : [one.in])));
    const among = links.filter(({ from, to }) => inside.has(from) && inside.has(to));
    const own = layOut(members.map((one) => thing(one, parts, held.has(one.id), plan.dirs.get(one.id), one.in !== undefined && inside.has(one.in) ? one.in : undefined)), among, among.length ? dir : 'grid');
    const block = around([...own.values()]);

    const [before, after] = [into(inside), out(inside)];
    const link = before ?? after;
    const across = dir === 'LR' || dir === 'RL';
    let want: { x: number; y: number };
    if (before && after && before.from !== after.to) {
      // A step put between two: in the middle of them if there is room there, else beside the middle.
      const [a, b] = [there.get(before.from)!, there.get(after.to)!];
      const mine = own.get(before.to)!;
      const [x, y] = [(a.x + a.w / 2 + b.x + b.w / 2) / 2, (a.y + a.h / 2 + b.y + b.h / 2) / 2];
      want = across
        ? { x: x - block.w / 2, y: y - (mine.y - block.y) - mine.h / 2 }
        : { x: x - (mine.x - block.x) - mine.w / 2, y: y - block.h / 2 };
      const middle = { ...want, w: block.w, h: block.h };
      const solid = [...there].flatMap(([id, box]) => (placed.get(id)!.now.kind === 'frame' ? [] : [box]));
      if (solid.some((box) => near(middle, box, APART - 1))) {
        // The side that no line has to be crossed to get to, after the two or before them.
        const two = around([a, b]);
        const sides = across
          ? [{ x: want.x, y: two.y + two.h + APART }, { x: want.x, y: two.y - APART - block.h }]
          : [{ x: two.x + two.w + APART, y: want.y }, { x: two.x - APART - block.w, y: want.y }];
        const clear = sides.find((side) => {
          const strip = around([{ ...side, w: block.w, h: block.h }, across ? { ...middle, y: a.y, h: a.h } : { ...middle, x: a.x, w: a.w }]);
          return !runs.some((run) => near(strip, run, 0)) && !solid.some((box) => near({ ...side, w: block.w, h: block.h }, box, APART - 1));
        });
        want = clear ?? sides[0]!;
      }
    } else if (link) {
      const forward = link === before;
      const anchor = there.get(forward ? link.from : link.to)!;
      const mine = own.get(forward ? link.to : link.from)!;
      const [width, height] = link.text ? labelSize(link.text) : [0, 0];
      const gap = Math.max(GAP, (across ? width : height) + 24);
      const ahead = forward === (dir !== 'BT' && dir !== 'RL');
      want = across
        ? { x: ahead ? anchor.x + anchor.w + gap : anchor.x - gap - block.w, y: anchor.y + anchor.h / 2 - (mine.y - block.y) - mine.h / 2 }
        : { x: anchor.x + anchor.w / 2 - (mine.x - block.x) - mine.w / 2, y: ahead ? anchor.y + anchor.h + gap : anchor.y - gap - block.h };
    } else {
      const beside = [...there].filter(([id]) => frame === undefined || (id !== frame && covers(there.get(frame)!, there.get(id)!))).map(([, box]) => box);
      const under = frame === undefined ? null : there.get(frame)!;
      const all_ = beside.length ? around(beside) : null;
      want = under
        ? { x: under.x + PAD, y: all_ ? all_.y + all_.h + APART / 2 : under.y + head(String(all.get(frame!)!.now.text ?? ''), under.w) }
        : { x: all_?.x ?? 0, y: all_ ? all_.y + all_.h + GAP : 0 };
    }

    let spot = frame === undefined ? null : inFrame(plan, placed, there, frame, block, want, dir, link ? GAP : APART / 2);
    if (frame !== undefined && !spot) {
      plan.notes.push(`${named(ids)} did not fit in frame "${frame}" without covering other things: beside it instead.`);
      frame = undefined;
    }
    if (!spot) {
      const taken = [...there.values(), ...runs];
      spot = room(block, want, taken, APART, dir) ?? { x: around(taken).x, y: around(taken).y + around(taken).h + GAP };
    }
    for (const one of members) {
      const box = own.get(one.id)!;
      give(plan, one.id, { x: Math.round(box.x - block.x + spot.x), y: Math.round(box.y - block.y + spot.y), w: box.w, h: box.h });
      placed.set(one.id, one);
      there.set(one.id, boxOf(one, parts));
    }
  }
}

/**
 * Room for a block in a frame that is there. Where there is none the frame is
 * made taller or wider, and those around it with it, if that covers nothing.
 * A frame is never moved.
 */
function inFrame(plan: Plan, placed: Map<string, One>, boxes: Map<string, Box>, frame: string, block: Box, want: { x: number; y: number }, dir: Dir, gap: number): { x: number; y: number } | null {
  const { all } = plan;
  const outer = boxes.get(frame)!;
  const title = head(String(all.get(frame)!.now.text ?? ''), outer.w);
  /** The frames around this one, the closest first, which it may lie on. */
  const up = [...boxes].filter(([id, box]) => id !== frame && placed.get(id)!.now.kind === 'frame' && covers(box, outer)).sort(([, a], [, b]) => a.w * a.h - b.w * b.h).map(([id]) => id);
  const others = [...boxes].filter(([id]) => id !== frame && !up.includes(id));
  const within = { x: outer.x + PAD, y: outer.y + title, w: outer.w - 2 * PAD, h: outer.h - title - PAD };
  // One that a line joins to what is there is far enough off for the line to be seen.
  const spot = room(block, want, others.map(([, box]) => box), gap, dir, within);
  if (spot) return spot;

  const members = others.filter(([, box]) => covers(outer, box));
  const content = members.length ? around(members.map(([, box]) => box)) : null;
  const below = { x: outer.x + PAD, y: content ? content.y + content.h + gap : outer.y + title };
  const right = { x: content ? content.x + content.w + gap : outer.x + PAD, y: outer.y + title };
  for (const at of dir === 'LR' || dir === 'RL' ? [right, below] : [below, right]) {
    const grown = new Map([[frame, { ...outer, w: Math.max(outer.w, at.x + block.w + PAD - outer.x), h: Math.max(outer.h, at.y + block.h + PAD - outer.y) }]]);
    let child = grown.get(frame)!;
    for (const id of up) {
      const box = boxes.get(id)!;
      child = { ...box, w: Math.max(box.w, child.x + child.w + PAD - box.x), h: Math.max(box.h, child.y + child.h + PAD - box.y) };
      grown.set(id, child);
    }
    // What it grows over, and did not hold before, is in the way.
    const free = [...grown].every(([id, box]) => [...boxes].every(([other, one]) => grown.has(other) || !near(box, one, 0) || covers(boxes.get(id)!, one)));
    if (!free) continue;
    for (const [id, box] of grown) {
      if (box.w === boxes.get(id)!.w && box.h === boxes.get(id)!.h) continue;
      give(plan, id, { w: Math.ceil(box.w), h: Math.ceil(box.h) });
      boxes.set(id, { ...box, w: Math.ceil(box.w), h: Math.ceil(box.h) });
    }
    return at;
  }
  return null;
}

/**
 * Sides for the lines that are new, or for all of them where all was laid out
 * anew. On a board that is new, only where an end was put here: one that comes
 * with all its places is as its maker drew it.
 */
function handed(plan: Plan, arrange: boolean, onOne: boolean): void {
  const { all, parts } = plan;
  const nodes = [...all.values()].filter((one) => isNode(one) && hasPlace(one));
  const boxes = new Map(nodes.map((one) => [one.id, boxOf(one, parts)]));
  const frames = new Map(nodes.filter((one) => one.now.kind === 'frame').map((one) => [one.id, boxes.get(one.id)!]));
  const things = nodes.filter((one) => one.now.kind !== 'frame');
  /** A line does not run through the name of a frame either. */
  const names = nodes.flatMap((one) => {
    const { kind, text } = one.now as Partial<Node>;
    const box = boxes.get(one.id)!;
    return kind === 'frame' && typeof text === 'string' && text.trim() ? [{ x: box.x, y: box.y, w: Math.min(box.w, long(text.trim().split('\n')[0]!) + 24), h: head(text, box.w) - 8 }] : [];
  });
  const taken = new Map<string, Set<string>>();
  const ways = (a: string, b: string) => { const key = `${a}\u001f${b}`; const set = taken.get(key) ?? new Set<string>(); taken.set(key, set); return set; };
  /** By which side of a thing lines leave it, and by which they come to it. */
  const [leaving, coming] = [new Set<string>(), new Set<string>()];
  const runs: { from: unknown; to: unknown; path: [number, number][] }[] = [];
  const lines = [...all.values()].filter((one) => one.now.kind === 'line');
  /** Looking at every other line, for each, takes too long with very many. */
  const few = lines.length <= MOST_LINES;
  const note = (from: string, to: string, a: unknown, b: unknown) => { ways(from, to).add(`${String(a)} ${String(b)}`); ways(to, from).add(`${String(b)} ${String(a)}`); };
  const keep = (from: string, to: string, a: Side, b: Side) => {
    leaving.add(`${from}\u001f${a}`);
    coming.add(`${to}\u001f${b}`);
    if (few) runs.push({ from, to, path: way(boxes.get(from)!, a, boxes.get(to)!, b) });
  };
  const ours = (end: unknown) => typeof end === 'string' && plan.set.has(end);
  /** Its sides did before one of its ends was moved, and do no longer. */
  const stale = ({ now, was }: One) => {
    if (!was || now.fromSide === undefined || now.toSide === undefined) return false;
    const ends = [now.from, now.to].map((end) => (typeof end === 'string' ? all.get(end) : undefined));
    const [a, b] = ends.map((end) => (end?.was ? standing(end.was as Node) : undefined));
    const [c, d] = ends.map((end) => (end ? boxes.get(end.id) : undefined));
    if (!a || !b || !c || !d || (a.x === c.x && a.y === c.y && b.x === d.x && b.y === d.y)) return false;
    return fits(a, b, now.fromSide as Side, now.toSide as Side) && !fits(c, d, now.fromSide as Side, now.toSide as Side);
  };
  const fresh = (one: One) => arrange || stale(one) || (!one.was && one.now.fromSide === undefined && one.now.toSide === undefined && (onOne || ours(one.now.from) || ours(one.now.to)));
  const found: One[] = [];
  for (const one of lines) {
    const { from, to } = one.now;
    if (fresh(one)) { found.push(one); continue; }
    if (typeof from !== 'string' || typeof to !== 'string') continue;
    note(from, to, one.now.fromSide, one.now.toSide);
    const [a, b] = [boxes.get(from), boxes.get(to)];
    const sides = a && b ? sidesFor(one.now, a, b) : null;
    if (sides) keep(from, to, sides[0], sides[1]);
  }
  /** Those that go on with the flow first: the ones that go back find their way around them. */
  const back = ({ now }: One) => {
    const [a, b] = [now.from, now.to].map((end) => (typeof end === 'string' ? boxes.get(end) : undefined));
    if (!a || !b) return 0;
    return plan.dir === 'LR' ? Number(b.x < a.x + a.w) : plan.dir === 'RL' ? Number(b.x + b.w > a.x) : plan.dir === 'BT' ? Number(b.y + b.h > a.y) : Number(b.y < a.y + a.h);
  };
  /** And of those, what joins frames: it has the fewest ways to go, and the others go around it. */
  const framed = ({ now }: One) => [now.from, now.to].filter((end) => typeof end === 'string' && frames.has(end)).length;
  for (const one of found.toSorted((a, b) => back(a) - back(b) || framed(b) - framed(a))) {
    const { from, to } = one.now;
    const [a, b] = [from, to].map((end) => (typeof end === 'string' ? boxes.get(end) : undefined));
    if (!a || !b) continue;
    // The frame that holds both decides which way is on.
    const holds = [...frames].filter(([id, box]) => id !== from && id !== to && covers(box, a) && covers(box, b)).sort(([, p], [, q]) => p.w * p.h - q.w * q.h)[0]?.[0];
    const dir = (holds === undefined ? undefined : plan.dirs.get(holds)) ?? plan.dir ?? 'grid';
    const others = [...names, ...things.filter((other) => other.id !== from && other.id !== to).map((other) => boxes.get(other.id)!)];
    /** A way that does not read as part of another line: no side that lines come by is left by, the line shows before and after it turns, and it runs on no other. */
    const better = (p: Side, q: Side, path: [number, number][]) => {
      if (coming.has(`${String(from)}\u001f${p}`) || leaving.has(`${String(to)}\u001f${q}`)) return false;
      // With a shorter end than this, the drawing puts a kink in it.
      const shows = (i: number, j: number) => Math.abs(path[i]![0] - path[j]![0]) + Math.abs(path[i]![1] - path[j]![1]) >= 28;
      if (p !== q && path.length > 2 && (!shows(0, 1) || !shows(path.length - 2, path.length - 1))) return false;
      // Two from one, or two to one, may go together for a while.
      return !runs.some((other) => along(path, other.path, other.from === from || other.to === to));
    };
    const sides = from === to ? ['right', 'top'] as const : sidesOf(a, b, others, dir, ways(from as string, to as string), few ? better : undefined);
    if (sides) {
      note(from as string, to as string, sides[0], sides[1]);
      keep(from as string, to as string, sides[0], sides[1]);
      give(plan, one.id, { fromSide: sides[0], toSide: sides[1] });
    } else if (one.was && ((one.was as Line).fromSide || (one.was as Line).toSide)) give(plan, one.id, { fromSide: null, toSide: null });
  }
}

/** What an agent gave to make a widget of: where it is a board, with its flowchart drawn and everything placed. */
export function placedCode(said: string, before: string | null): { code: string; notes: string[] } {
  const board = boardSaid(said);
  if (!board) return { code: said, notes: [] };
  let was: Board | null = null;
  // One that no board can be made of is refused where the new one is made of it.
  try { was = before && isBoard(before) ? boardFrom(before) : null; } catch { /* as a new one */ }
  const drawn = spelled(board, was);
  const done = placed(drawn.said, was, drawn.chart);
  return { code: JSON.stringify(done.said), notes: [...drawn.notes ?? [], ...done.notes] };
}

/**
 * What `spelled` gave, with a place for everything that had none, and without
 * what only said how to find one. `notes`: what is to be said of that.
 */
export function placed(said: unknown, before: Board | null, chart: Flowchart | null = null): { said: unknown; notes: string[] } {
  if (!plain(said)) return { said, notes: [] };
  const { layout, arrange, mermaid: _, ...rest } = said;
  if (layout !== undefined && !(LAYOUTS as readonly unknown[]).includes(layout)) throw new Mistake(`"layout" is one of ${LAYOUTS.join(', ')}.`);
  if (arrange !== undefined && typeof arrange !== 'boolean') throw new Mistake('"arrange" is true or false.');
  const items = Array.isArray(said.items) ? said.items : said.items === undefined && arrange ? [] : null;
  if (!items) return { said, notes: chart?.notes ?? [] };

  const all = after(items, before);
  // Said before anything is laid out: that takes long for what no board holds anyway.
  if (all.size > MOST) throw new Mistake(`A board holds ${MOST} items at most, lines among them.`);
  const nodes = [...all.values()].filter(isNode);
  // Both or neither: one that says half of a place is refused for it (board.ts).
  const fresh = nodes.filter((one) => !one.was && !hasPlace(one));
  const parts = { ...before?.parts, ...(plain(said.parts) ? said.parts as Board['parts'] : {}) };
  const links: Link[] = [...all.values()].flatMap(({ id, now }) => (now.kind === 'line' && typeof now.from === 'string' && typeof now.to === 'string' && all.has(now.from) && all.has(now.to)
    ? [{ from: now.from, to: now.to, ...(typeof now.text === 'string' ? { text: now.text } : {}), ...(chart?.lengths.has(id) ? { minlen: chart.lengths.get(id)! } : {}) }]
    : []));
  links.push(...(chart?.hidden ?? []).filter(({ from, to }) => all.has(from) && all.has(to)));
  const missing = items.flatMap((item) => (plain(item) && item.gone !== true && all.get(String(item.id))?.now.kind === 'line'
    ? [item.from, item.to].filter((end) => typeof end === 'string' && !all.has(end)).map((end) => `Line "${String(item.id)}" is not drawn: "${String(end)}" is no item on the board.`)
    : []));
  const dirs = new Map([...(chart?.dirs ?? [])]);
  for (const one of nodes) if (one.layout) dirs.set(one.id, DIR[one.layout]);
  const dir = layout === undefined ? chart?.dir ?? goes(before) : DIR[layout as Layout];
  const plan: Plan = { all, parts, links, dir, dirs, set: new Map(), notes: [...chart?.notes ?? [], ...missing.slice(0, 5)], left: new Set() };
  if (links.length > MOST_LINES && (arrange === true || fresh.length)) {
    plan.notes.push(`${links.length} lines are too many to lay out by (${MOST_LINES} at most): what had no place is set out in rows. Draw several smaller boards.`);
    [plan.links, plan.dir, plan.dirs] = [[], 'grid', new Map()];
  }

  if (arrange === true || (fresh.length && fresh.length === nodes.length)) whole(plan, nodes.filter((one) => arrange === true || !hasPlace(one)), arrange === true);
  else if (fresh.length) beside(plan, nodes, fresh);
  if (arrange !== true) {
    for (const one of nodes) {
      if (one.in === undefined || !one.was || fresh.includes(one)) continue;
      if (!plan.left.has(one.in) && !covers(boxOf(all.get(one.in)!, parts), boxOf(one, parts))) plan.notes.push(`"${one.id}" stays where it is, not in "${one.in}": "in" places a new item, "arrange" lays all out again.`);
    }
  }
  for (const [id, more] of plan.set) {
    const { x, y, w = 0, h = 0 } = { ...all.get(id)!.now, ...more } as Partial<Node>;
    if (x !== undefined && (Math.abs(x) + w > FAR || Math.abs(y!) + h > FAR)) throw new Mistake('This comes out too large for one board: draw it as several.');
  }
  handed(plan, arrange === true, before !== null);

  const spoken = new Set<unknown>();
  const next = items.filter((item) => !plain(item) || !plan.left.has(item.id as string)).map((item) => {
    if (!plain(item)) return item;
    const { in: _in, layout: _layout, ...one } = item;
    if (one.gone === true) return one;
    spoken.add(one.id);
    return { ...one, ...plan.set.get(one.id as string) };
  });
  for (const [id, more] of plan.set) {
    if (spoken.has(id)) continue;
    // Of what is there and was not named, only what is now other than it was.
    const was = all.get(id)!.was as unknown as Said;
    const changed = Object.entries(more).filter(([key, value]) => (value === null ? was[key] !== undefined : was[key] !== value));
    if (changed.length) next.push({ id, ...Object.fromEntries(changed) });
  }
  return { said: { ...rest, items: next }, notes: plan.notes };
}
