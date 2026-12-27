// An agent cannot see how tall words make a box, so it need not say where
// anything goes. What it writes on a board without "x" and "y" is given them
// here, before it is stored as any other item: sizes from the words, places by
// the lines and the frames. What already has a place keeps it, and what is new
// goes near what it joins, where there is room; all of it is laid out anew only
// where the agent asks for that outright, with "arrange".

import { boardFrom, isBoard, LAYOUTS, sizeOf, type Board, type Item, type Layout, type Line, type Node } from '../../../widgets/src/board.ts';
import { labelSize, type Box } from '../../../widgets/src/board-routes.ts';
import { GAP, head, joinedBy, layOut, near, PAD, room, sidesOf, type Dir, type Link, type Thing } from './board-layout.ts';
import { flowchart, type Flowchart } from './board-mermaid.ts';
import { boardSaid, long, standing } from './board-notes.ts';
import { sized } from './board-size.ts';
import { Mistake } from './mistake.ts';

type Said = Record<string, unknown>;
const plain = (value: unknown): value is Said => typeof value === 'object' && value !== null && !Array.isArray(value);
const DIR: Record<Layout, Dir> = { down: 'TB', right: 'LR', grid: 'grid' };
/** Between something new and what was there. */
const APART = 48;

/**
 * A change, or a new board, with its flowchart taken apart into items. What
 * is said of an item by its id goes on what the flowchart says of it.
 */
export function spelled(said: unknown, before: Board | null): { said: unknown; chart: Flowchart | null } {
  if (!plain(said) || said.mermaid === undefined) return { said, chart: null };
  if (typeof said.mermaid !== 'string') throw new Mistake('"mermaid" is a string: a flowchart.');
  const { items = [] } = said;
  if (!Array.isArray(items)) return { said, chart: null };
  const chart = flowchart(said.mermaid, before);
  const own = new Map(items.filter(plain).map((item) => [item.id, item]));
  const drawn = chart.items.map((item) => { const more = own.get(item.id); own.delete(item.id); return { ...item, ...more }; });
  const { mermaid: _, ...rest } = said;
  return { said: { ...rest, items: [...drawn, ...items.filter((item) => !plain(item) || own.has(item.id))] }, chart };
}

/** One thing as it will be: what was there, with what is said of it now. */
interface One { id: string; now: Said; was: Item | null; in?: string; layout?: Layout }

const isNode = ({ now }: One) => typeof now.kind === 'string' && now.kind !== 'line';
const hasPlace = ({ now }: One) => now.x !== undefined || now.y !== undefined;
const boxOf = ({ now }: One, parts: Board['parts']): Box => {
  const [wide, high] = sizeOf(String(now.kind), parts);
  const { x = 0, y = 0, w = wide, h = high, text } = now as Partial<Node>;
  return standing({ id: '', kind: String(now.kind), x: Number(x), y: Number(y), w: Number(w), h: Number(h), ...(typeof text === 'string' ? { text } : {}) });
};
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
  const { kind, text, w, h } = one.now as Partial<Node>;
  const words = typeof text === 'string' ? text : '';
  const given = { ...(typeof w === 'number' ? { w } : {}), ...(typeof h === 'number' ? { h } : {}) };
  // A frame with things in it is as large as they ask.
  const size = kind === 'frame' && held ? { w: given.w ?? 0, h: given.h ?? 0 } : sized(String(kind), words, parts, given);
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
}
const give = (plan: Plan, id: string, more: Said) => {
  plan.set.set(id, { ...plan.set.get(id), ...more });
  Object.assign(plan.all.get(id)!.now, more);
};

/** The frame that lies most closely around a thing, of those on the board. */
function framing(one: One, nodes: One[], parts: Board['parts']): string | undefined {
  const box = boxOf(one, parts);
  const size = ({ w, h }: Box) => w * h;
  return nodes.filter((other) => other !== one && other.now.kind === 'frame' && covers(boxOf(other, parts), box) && size(boxOf(other, parts)) > size(box))
    .sort((a, b) => size(boxOf(a, parts)) - size(boxOf(b, parts)))[0]?.id;
}

/** All of the board laid out: a new one, or one that is to be arranged again, which keeps its corner. */
function whole(plan: Plan, nodes: One[], arrange: boolean): void {
  const { all, parts } = plan;
  const old = nodes.filter((one) => one.was && one.was.kind !== 'line');
  const corner = old.length ? around(old.map((one) => boxOf(one, parts))) : { x: 0, y: 0 };
  const within = new Map<string, string>();
  /** What was put wholly on another, as a tag on a card, goes with it. */
  const on = new Map<string, { id: string; dx: number; dy: number }>();
  for (const one of nodes) {
    const frame = one.in ?? (arrange && one.was ? framing(one, nodes, parts) : undefined);
    if (frame !== undefined) within.set(one.id, frame);
    if (!arrange || !one.was || one.now.kind === 'frame' || one.in !== undefined) continue;
    const box = boxOf(one, parts);
    const under = old.find((other) => other !== one && other.now.kind !== 'frame' && !on.has(other.id) && covers(boxOf(other, parts), box) && !covers(box, boxOf(other, parts)));
    if (under) on.set(one.id, { id: under.id, dx: box.x - boxOf(under, parts).x, dy: box.y - boxOf(under, parts).y });
  }
  const laid = nodes.filter((one) => !on.has(one.id));
  const held = new Set(within.values());
  const things = laid.map((one) => {
    const own = thing(one, parts, held.has(one.id), plan.dirs.get(one.id), within.get(one.id));
    // A frame that is there is made as large as it now needs to be, smaller too.
    return arrange && one.now.kind === 'frame' && held.has(one.id) ? { ...own, w: 0, h: 0 } : own;
  });
  const boxes = layOut(things, plan.links, plan.dir);
  for (const one of laid) {
    const box = boxes.get(one.id)!;
    give(plan, one.id, { x: box.x + Math.round(corner.x), y: box.y + Math.round(corner.y), w: box.w, h: box.h });
  }
  for (const [id, { id: under, dx, dy }] of on) {
    const { x, y } = all.get(under)!.now as unknown as Node;
    give(plan, id, { x: x + dx, y: y + dy });
  }
}

/** New things on a board that has some: each group of them that belongs together, near what it joins, where there is room. */
function beside(plan: Plan, nodes: One[], fresh: One[]): void {
  const { all, parts, links } = plan;
  const placed = new Map(nodes.filter(hasPlace).map((one) => [one.id, one]));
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
  groups = groups.filter((ids) => {
    if (links.some(({ from, to }) => ids.includes(from) !== ids.includes(to))) return true;
    const at = host(all.get(ids[0]!)!);
    loose.set(at, [...loose.get(at) ?? [], ...ids]);
    return false;
  });
  groups.push(...loose.values());
  const boxes = () => new Map([...placed].map(([id, one]) => [id, boxOf(one, parts)]));

  while (groups.length) {
    const tied = (ids: string[]) => links.find(({ from, to }) => (placed.has(from) && ids.includes(to)) || (placed.has(to) && ids.includes(from)));
    const ids = groups.find((one) => tied(one)) ?? groups[0]!;
    groups = groups.filter((one) => one !== ids);
    const members = ids.map((id) => all.get(id)!);
    let frame = host(members[0]!);
    const dir = (frame === undefined ? undefined : plan.dirs.get(frame)) ?? plan.dir ?? 'TB';
    const held = new Set(members.flatMap((one) => (one.in === undefined ? [] : [one.in])));
    const inside = new Set(ids);
    const among = links.filter(({ from, to }) => inside.has(from) && inside.has(to));
    const own = layOut(members.map((one) => thing(one, parts, held.has(one.id), plan.dirs.get(one.id), one.in !== undefined && inside.has(one.in) ? one.in : undefined)), among, among.length ? dir : 'grid');
    const block = around([...own.values()]);
    const there = boxes();

    const link = tied(ids);
    let want: { x: number; y: number };
    if (link) {
      const forward = placed.has(link.from);
      const anchor = there.get(forward ? link.from : link.to)!;
      const mine = own.get(forward ? link.to : link.from)!;
      const [width, height] = link.text ? labelSize(link.text) : [0, 0];
      const along = dir === 'LR' || dir === 'RL';
      const gap = Math.max(GAP, (along ? width : height) + 24);
      const ahead = forward === (dir !== 'BT' && dir !== 'RL');
      want = along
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

    let spot = frame === undefined ? null : inFrame(plan, placed, frame, block, want, dir, link ? GAP : APART / 2);
    if (frame !== undefined && !spot) {
      plan.notes.push(`${ids.map((id) => `"${id}"`).join(', ')} did not fit in frame "${frame}" without covering other things: beside it instead.`);
      frame = undefined;
    }
    if (!spot) {
      const taken = [...boxes().values()];
      spot = room(block, want, taken, APART, dir) ?? { x: around(taken).x, y: around(taken).y + around(taken).h + GAP };
    }
    for (const one of members) {
      const box = own.get(one.id)!;
      give(plan, one.id, { x: Math.round(box.x - block.x + spot.x), y: Math.round(box.y - block.y + spot.y), w: box.w, h: box.h });
      placed.set(one.id, one);
    }
  }
}

/**
 * Room for a block in a frame that is there. Where there is none the frame is
 * made taller or wider, and those around it with it, if that covers nothing.
 * A frame is never moved.
 */
function inFrame(plan: Plan, placed: Map<string, One>, frame: string, block: Box, want: { x: number; y: number }, dir: Dir, gap: number): { x: number; y: number } | null {
  const { all, parts } = plan;
  const boxes = new Map([...placed].map(([id, one]) => [id, boxOf(one, parts)]));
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
    for (const [id, box] of grown) if (box.w !== boxes.get(id)!.w || box.h !== boxes.get(id)!.h) give(plan, id, { w: Math.ceil(box.w), h: Math.ceil(box.h) });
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
  const note = (from: string, to: string, a: unknown, b: unknown) => { ways(from, to).add(`${String(a)} ${String(b)}`); ways(to, from).add(`${String(b)} ${String(a)}`); };
  const lines = [...all.values()].filter((one) => one.now.kind === 'line');
  const ours = (end: unknown) => typeof end === 'string' && plan.set.has(end);
  const fresh = (one: One) => arrange || (!one.was && one.now.fromSide === undefined && one.now.toSide === undefined && (onOne || ours(one.now.from) || ours(one.now.to)));
  for (const { now } of lines.filter((one) => !fresh(one))) if (typeof now.from === 'string' && typeof now.to === 'string') note(now.from, now.to, now.fromSide, now.toSide);
  for (const one of lines.filter(fresh)) {
    const { from, to } = one.now;
    const [a, b] = [from, to].map((end) => (typeof end === 'string' ? boxes.get(end) : undefined));
    if (!a || !b) continue;
    // The frame that holds both decides which way is on.
    const [first, second] = [a, b];
    const holds = [...frames].filter(([id, box]) => id !== from && id !== to && covers(box, first) && covers(box, second)).sort(([, p], [, q]) => p.w * p.h - q.w * q.h)[0]?.[0];
    const dir = (holds === undefined ? undefined : plan.dirs.get(holds)) ?? plan.dir ?? 'grid';
    const others = [...names, ...things.filter((other) => other.id !== from && other.id !== to).map((other) => boxes.get(other.id)!)];
    const found = from === to ? ['right', 'top'] as const : sidesOf(a, b, others, dir, ways(from as string, to as string));
    if (found) {
      note(from as string, to as string, found[0], found[1]);
      give(plan, one.id, { fromSide: found[0], toSide: found[1] });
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
  return { code: JSON.stringify(done.said), notes: done.notes };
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
  const nodes = [...all.values()].filter(isNode);
  // Both or neither: one that says half of a place is refused for it (board.ts).
  const fresh = nodes.filter((one) => !one.was && !hasPlace(one));
  const parts = { ...before?.parts, ...(plain(said.parts) ? said.parts as Board['parts'] : {}) };
  const links: Link[] = [...all.values()].flatMap(({ id, now }) => (now.kind === 'line' && typeof now.from === 'string' && typeof now.to === 'string' && all.has(now.from) && all.has(now.to)
    ? [{ from: now.from, to: now.to, ...(typeof now.text === 'string' ? { text: now.text } : {}), ...(chart?.lengths.has(id) ? { minlen: chart.lengths.get(id)! } : {}) }]
    : []));
  links.push(...(chart?.hidden ?? []).filter(({ from, to }) => all.has(from) && all.has(to)));
  const dirs = new Map([...(chart?.dirs ?? [])]);
  for (const one of nodes) if (one.layout) dirs.set(one.id, DIR[one.layout]);
  const dir = layout === undefined ? chart?.dir ?? goes(before) : DIR[layout as Layout];
  const plan: Plan = { all, parts, links, dir, dirs, set: new Map(), notes: [...chart?.notes ?? []] };

  if (arrange === true || (fresh.length && fresh.length === nodes.length)) whole(plan, nodes.filter((one) => arrange === true || !hasPlace(one)), arrange === true);
  else if (fresh.length) beside(plan, nodes, fresh);
  if (arrange !== true) {
    for (const one of nodes) {
      if (one.in === undefined || !one.was || fresh.includes(one)) continue;
      if (!covers(boxOf(all.get(one.in)!, parts), boxOf(one, parts))) plan.notes.push(`"${one.id}" stays where it is, not in "${one.in}": "in" places a new item, "arrange" lays all out again.`);
    }
  }
  handed(plan, arrange === true, before !== null);

  const spoken = new Set<unknown>();
  const next = items.map((item) => {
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
