// What is wrong with a board an agent drew. It is drawn in Chromium by the script
// that shows a reader a board, and measured in the page: where things came to lie,
// which way the lines went, and which words can be seen. Nothing is guessed from
// its JSON. Playwright runs its test in Node, so nothing here is only Bun's.

import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { chromium, type Page } from '@playwright/test';

import { fitted } from '../../packages/core/src/shared/fitted.ts';
import { boardFrom, GROUPS, type Board, type End, type Item, type Line, type Node, type Tone } from '#widgets/board.ts';

export const CHECKS = ['board', 'overlap', 'clipped', 'through', 'label', 'lines', 'align', 'words', 'links', 'kept', 'asked'] as const;
export type Check = (typeof CHECKS)[number];
/** What is wrong, by check. None: it could not be measured, as there is no board. */
export type Found = Record<Check, string[] | null>;

/** A word, or any of several ways to write it. */
type Word = string | string[];
export interface Task {
  id: string;
  title: string;
  /**
   * Without one, a small task. `scenes`: what people put on one large board, of several kinds of content.
   * `practice` and `unseen`: many kinds of picture, split so that the product is mended by the first only.
   */
  set?: 'hard' | 'scenes' | 'practice' | 'unseen';
  /** As a user says it. All that the agent is told. */
  ask: string;
  /** The board that is there to begin with, of an edit. */
  seed?: Item[];
  /** What a person put where they liked. It need not line up with anything. */
  loose?: string[];
  /** Of an item of the seed, by id or `*` for all: the fields that may change, and `gone`. */
  may?: Record<string, string[]>;
  words: Word[];
  /** From a thing that says the one to a thing that says the other, directly or by way of things named in no link. */
  links?: string[][];
  unlinked?: string[][];
  absent?: string[];
  tones?: Record<string, Tone>;
  kinds?: string[];
  /** By the title of a frame, what lies in it. */
  inside?: Record<string, string[]>;
  /** By the name of a column, what stands under it. */
  columns?: Record<string, string[]>;
  /** What comes one after another, all downwards or all to the right. */
  order?: Word[];
  /** What is asked next, once the first drawing is done, of the same board. */
  then?: Then;
}
/** `gone`: words of the first drawing that the change takes away, or may. Neither they nor those in `absent` are asked for any more. */
export type Then = Pick<Task, 'ask' | 'words' | 'links' | 'unlinked' | 'absent' | 'tones' | 'kinds' | 'inside' | 'columns' | 'order'> & {
  gone?: Word[];
  /**
   * The connections of the first drawing that the change takes away. Where it is said, if only as none, the
   * others are asked for still, but those of a thing that is gone.
   */
  cut?: string[][];
};

interface Box { x: number; y: number; w: number; h: number }
/** A stretch of words. `goesOn`: it is the next line of the one before, after a break in the same text. */
interface Words { said: string; box: Box; goesOn: boolean }
/** What the page shows, in the board's own measure. Lines in the order they are painted. */
interface Drawn {
  nodes: {
    id: string; box: Box; words: Words[]; clipped: string[];
    /** How tall it is before it is turned: `box` is what goes round it once it is. */
    tall: number;
    /** Whether anything of it is to be seen. What is not is in the way of nothing. */
    shown: boolean;
    /** Whether something of it is painted that nothing shows through. */
    solid: boolean;
    /** Where its words and what is painted of it are. */
    seen: Box;
    /** Whether a border or a ground goes round the whole box, so that its edges are to be seen. */
    framed: boolean;
    /** Of a field: the box one types in, under its name. */
    input: Box | null;
    /** What stands first in a timeline of dates and has none. */
    undated: string | null;
  }[];
  /** `shown`: whether the line itself is to be seen, its words aside. */
  lines: { id: string; shown: boolean; points: [number, number][]; label: { words: Words[]; box: Box } | null }[];
}

/** Runs in the page, so it takes nothing from around it. */
function measure(): Drawn {
  const toBoard = document.querySelector<SVGGraphicsElement>('.x6-graph-svg-viewport')!.getScreenCTM()!.inverse();
  const boxOf = (rect: DOMRect): Box => {
    const [from, to] = [new DOMPoint(rect.left, rect.top).matrixTransform(toBoard), new DOMPoint(rect.right, rect.bottom).matrixTransform(toBoard)];
    return { x: from.x, y: from.y, w: to.x - from.x, h: to.y - from.y };
  };
  const nodes = [...document.querySelectorAll('.x6-node[data-cell-id]')].map((cell) => {
    const holder = cell.querySelector('foreignObject')!;
    const box = boxOf(holder.getBoundingClientRect());
    const words: Words[] = [];
    let last: globalThis.Node | null = null;
    const clipped = new Set<string>();
    const none = (colour: string) => colour === 'transparent' || colour === 'none' || /(?:,|\/) ?0\)$/u.test(colour);
    const walker = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const said = text.textContent!.trim();
      if (!said || !text.parentElement!.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const ink = getComputedStyle(text.parentElement!);
      if (none(text.parentElement instanceof SVGElement ? ink.fill : ink.color)) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      const at = boxOf(range.getBoundingClientRect());
      if (!at.w) continue;
      let before = text.previousSibling;
      while (before instanceof HTMLBRElement) before = before.previousSibling;
      words.push({ said, box: at, goesOn: before !== text.previousSibling && before === last });
      last = text;
      if (at.x < box.x - 2 || at.y < box.y - 2 || at.x + at.w > box.x + box.w + 2 || at.y + at.h > box.y + box.h + 2) clipped.add(said);
    }
    // What hides what does not fit: a box, a cell, a line that ends in "…".
    for (const element of holder.querySelectorAll('*')) {
      if (!(element instanceof HTMLElement) || !element.textContent?.trim() || !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const { overflowX, overflowY } = getComputedStyle(element);
      if ((overflowX !== 'visible' && element.scrollWidth > element.clientWidth + 1) || (overflowY !== 'visible' && element.scrollHeight > element.clientHeight + 1)) clipped.add(element.textContent.trim().slice(0, 30));
    }
    // A shape may be painted beside the box its words are in.
    const painted = [...cell.querySelectorAll('*')].filter((element) => {
      if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
      const style = getComputedStyle(element);
      if (element instanceof SVGGeometryElement) return !none(style.stroke) || !none(style.fill);
      return element instanceof HTMLElement && (!none(style.backgroundColor) || style.backgroundImage !== 'none' || (['Top', 'Right', 'Bottom', 'Left'] as const).some((side) => parseFloat(style[`border${side}Width`]) > 0 && !none(style[`border${side}Color`])));
    });
    const paint = painted.map((element) => boxOf(element.getBoundingClientRect())).filter((at) => at.w || at.h);
    // A colour that is partly seen through says so last, after a `/` or as the fourth of `rgba`.
    const opaque = (colour: string) => !none(colour) && Number(/(?:\/|rgba\([^)]*,) ?([\d.]+)\)$/u.exec(colour)?.[1] ?? 1) >= 1;
    const solid = painted.some((element) => {
      for (let at: Element | null = element; at && at !== cell; at = at.parentElement) if (Number(getComputedStyle(at).opacity) < 1) return false;
      const style = getComputedStyle(element);
      return element instanceof SVGGeometryElement ? opaque(style.fill) && Number(style.fillOpacity) >= 1 : opaque(style.backgroundColor) || style.backgroundImage !== 'none';
    });
    const framed = paint.some((at) => Math.abs(at.x - box.x) <= 1 && Math.abs(at.y - box.y) <= 1 && Math.abs(at.x + at.w - box.x - box.w) <= 1 && Math.abs(at.y + at.h - box.y - box.h) <= 1);
    const all = [...paint, ...words.map((word) => word.box)];
    const [left, top] = [Math.min(...all.map((at) => at.x)), Math.min(...all.map((at) => at.y))];
    const seen = all.length ? { x: left, y: top, w: Math.max(...all.map((at) => at.x + at.w)) - left, h: Math.max(...all.map((at) => at.y + at.h)) - top } : box;
    // A picture has neither words nor paint of its own.
    const shown = all.length > 0 || [...holder.querySelectorAll('img, video, canvas, iframe')].some((element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
    const input = holder.querySelector('.astryx-text-input');
    const first = holder.querySelector('.ink-timeline.ink-dated>li:first-child');
    const undated = first && !first.querySelector('b')!.textContent!.trim() ? first.querySelector('p')!.textContent!.trim() : null;
    return { id: cell.getAttribute('data-cell-id')!, box, tall: holder.height.baseVal.value, shown, solid, seen, framed, words, clipped: [...clipped], input: input ? boxOf(input.getBoundingClientRect()) : null, undated };
  });
  const lines = [...document.querySelectorAll('.x6-edge[data-cell-id]')].map((cell) => {
    const path = cell.querySelector<SVGPathElement>('path.ink-line')!;
    const through = toBoard.multiply(path.getScreenCTM()!);
    const length = path.getTotalLength();
    const points = Array.from({ length: Math.ceil(length / 2) + 1 }, (_, at): [number, number] => {
      const point = path.getPointAtLength(Math.min(length, at * 2)).matrixTransform(through);
      return [point.x, point.y];
    });
    const label = cell.querySelector('.x6-edge-label');
    const { stroke, strokeWidth, strokeOpacity } = getComputedStyle(path);
    const shown = path.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && stroke !== 'none' && stroke !== 'transparent' && !/(?:\/|rgba\([^)]*,) ?0\)$/u.test(stroke) && parseFloat(strokeWidth) > 0 && Number(strokeOpacity) > 0;
    const at = label && boxOf(label.getBoundingClientRect());
    // By its lines, so that they are read as those of a thing are. An empty one holds a sign that is not seen.
    const words = [...label?.querySelectorAll('.v-line:not(.v-empty-line)') ?? []].map((one, index) => ({ said: one.textContent!.trim(), box: at!, goesOn: index > 0 }));
    return { id: cell.getAttribute('data-cell-id')!, shown, points, label: at ? { words, box: at } : null };
  });
  return { nodes, lines };
}

// --- Judging --------------------------------------------------------------------------------------

const meet = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
const holds = (a: Box, b: Box) => b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.w <= a.x + a.w + 1 && b.y + b.h <= a.y + a.h + 1;
/** How many of a line's points, one every 2px, lie in a box made larger by so much. */
const inside = (points: [number, number][], box: Box, by: number) => points.filter(([x, y]) => x > box.x - by && x < box.x + box.w + by && y > box.y - by && y < box.y + box.h + by).length;
/** How far it is from one box to another. */
const apart = (a: Box, b: Box) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
/** Further apart than this, nobody sees whether two line up. */
const NEAR = 200;
/** Nor a miss of this little: a board is mostly shown smaller than it is. */
const UNSEEN = 2;
/** What one line of words takes, however little height a shape was given for it. */
const ONE_LINE = 40;
/** A point this near to a box is on it. */
const ON = 4;
/** A thing in a frame that comes nearer to its edge than this looks stuck to it. */
const TOUCHING = 4;
const touches = (frame: Box, b: Box) => Math.min(b.x - frame.x, b.y - frame.y, frame.x + frame.w - b.x - b.w, frame.y + frame.h - b.y - b.h) < TOUCHING;
/** Words in one of these are to fit the shape as it is. The other things are as tall as their words, unless a height is said. */
const SHAPED = new Set<string>([...GROUPS.shapes, 'note']);
/** The longest stretch of the one that lies on the other. */
function along(one: [number, number][], other: [number, number][]): number {
  let [run, most] = [0, 0];
  for (const [x, y] of one) {
    run = other.some(([a, b]) => Math.abs(a - x) < 2.5 && Math.abs(b - y) < 2.5) ? run + 2 : 0;
    most = Math.max(most, run);
  }
  return most;
}
/** How far a line goes along a side of a thing without leaving it. One that comes to the side has but a few px there. */
function beside(points: [number, number][], box: Box): number {
  const sides = [[0, box.x, box.y, box.y + box.h], [0, box.x + box.w, box.y, box.y + box.h], [1, box.y, box.x, box.x + box.w], [1, box.y + box.h, box.x, box.x + box.w]] as const;
  return Math.max(...sides.map(([axis, at, from, to]) => {
    let [run, most] = [0, 0];
    for (const point of points) {
      run = Math.abs(point[axis] - at) < 2.5 && point[1 - axis]! >= from && point[1 - axis]! <= to ? run + 2 : 0;
      most = Math.max(most, run);
    }
    return most;
  }));
}
/** A corner of a line takes 8px. A line that comes back nearer to its way out than two of them is knotted there. */
const KNOT = 16;
/** Where a line goes out one way and comes straight back beside itself: a curl, or a spur. */
function knots(points: [number, number][]): [number, number][] {
  return ([0, 1] as const).flatMap((axis) => {
    const at = (index: number) => points[index]![axis];
    const turns: number[] = [];
    // A turn is the furthest the line got before it came 4px back.
    let [low, high, way] = [0, 0, 0];
    points.forEach((_, now) => {
      if (at(now) > at(high)) high = now;
      if (at(now) < at(low)) low = now;
      if (way >= 0 && at(high) - at(now) > 4) {
        if (way > 0) turns.push(high);
        [way, low] = [-1, now];
      } else if (way <= 0 && at(now) - at(low) > 4) {
        if (way < 0) turns.push(low);
        [way, high] = [1, now];
      }
    });
    return turns.filter((turn) => {
      const back = points.slice(0, turn).findLast((point) => Math.abs(point[axis] - at(turn)) >= 4)!;
      const on = points.slice(turn).find((point) => Math.abs(point[axis] - at(turn)) >= 4)!;
      return Math.abs(back[1 - axis]! - on[1 - axis]!) < KNOT;
    }).map((turn) => points[turn]!);
  });
}
/** Which way a line goes at one of its points. */
function wayAt(points: [number, number][], at: number): [number, number] {
  const [from, to] = [points[Math.max(0, at - 2)]!, points[Math.min(points.length - 1, at + 2)]!];
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  return [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
}
/**
 * Whether another line goes under the words of one the way their own line goes there, and beside it: which of
 * the two they name cannot be told. One that only crosses them leaves no doubt.
 */
function alongside(own: [number, number][], words: Box, other: [number, number][]): boolean {
  const off = ([x, y]: [number, number]) => Math.hypot(x - words.x - words.w / 2, y - words.y - words.h / 2);
  const way = wayAt(own, own.reduce((best, point, at) => (off(point) < off(own[best]!) ? at : best), 0));
  let [run, most] = [0, 0];
  other.forEach((point, at) => {
    const [x, y] = wayAt(other, at);
    const beside = inside([point], words, -1) && Math.abs(x * way[1] - y * way[0]) < 0.25 && !own.some(([a, b]) => Math.hypot(a - point[0], b - point[1]) < 3);
    run = beside ? run + 2 : 0;
    most = Math.max(most, run);
  });
  return most >= 10;
}
/** Where a box lies to the oval that goes round another: all in it, all out of it, or across its edge. */
function within(box: Box, oval: Box): 'in' | 'out' | 'across' {
  const [rx, ry] = [oval.w / 2, oval.h / 2];
  const off = (x: number, y: number) => Math.hypot((x - oval.x - rx) / rx, (y - oval.y - ry) / ry);
  // The box of words has room above and below its letters, so its edges may reach a little over.
  const [left, top, right, foot] = [box.x + 2, box.y + 2, box.x + box.w - 2, box.y + box.h - 2];
  if ([off(left, top), off(right, top), off(left, foot), off(right, foot)].every((far) => far <= 1)) return 'in';
  const near = (value: number, from: number, to: number) => Math.min(to, Math.max(from, value));
  return off(near(oval.x + rx, left, right), near(oval.y + ry, top, foot)) >= 1 ? 'out' : 'across';
}
/** Whether the oval of one lies all inside that of another. */
const ringed = (inner: Box, outer: Box) => Array.from({ length: 32 }, (_, at) => at * Math.PI / 16).every((turn) => {
  const [x, y] = [inner.x + inner.w / 2 + Math.cos(turn) * inner.w / 2, inner.y + inner.h / 2 + Math.sin(turn) * inner.h / 2];
  return Math.hypot((x - outer.x - outer.w / 2) / (outer.w / 2), (y - outer.y - outer.h / 2) / (outer.h / 2)) <= 1.02;
});
const pairs = <T>(all: T[]): [T, T][] => all.flatMap((one, at) => all.slice(at + 1).map((other): [T, T] => [one, other]));

/**
 * Digits in a circle, or with a full stop of their own. Made plain, they would run into the number beside them.
 * And those that are raised or lowered: `x²` is not `x2`.
 */
const MARKERS = /([\u00b2\u00b3\u00b9\u2070-\u209f\u2460-\u2473\u2488-\u249b\u24ea\u3251-\u325f\u32b1-\u32bf]+)/u;
/**
 * As words are compared: width, case, blanks and the commas of thousands make no difference. A blank
 * between two numbers does, and so does a circle round a digit or where it stands.
 */
const plain = (said: string) => said.split(MARKERS).map((part, at) => (at % 2 ? part : part.normalize('NFKC'))).join('').toLowerCase()
  .replace(/(?<=\d),(?=\d{3})/gu, '').replace(/[^\S\n]+/gu, ' ').replace(/(?<!\d\.?) | (?!\d)/gu, '');
/** Words as they are read: what a line break parts is one, except two numbers, one under the other. */
const read = (words: Words[]) => words.reduce<{ said: string; box: Box }[]>((all, { said, box, goesOn }) => {
  const before = all.at(-1);
  if (!before || !goesOn || (/\d$/u.test(before.said) && /^\d/u.test(said))) return [...all, { said, box }];
  const [x, y] = [Math.min(before.box.x, box.x), Math.min(before.box.y, box.y)];
  const both = { x, y, w: Math.max(before.box.x + before.box.w, box.x + box.w) - x, h: Math.max(before.box.y + before.box.h, box.y + box.h) - y };
  return [...all.slice(0, -1), { said: before.said + said, box: both }];
}, []);
/** A number is not found inside a longer one. */
const has = (text: string, word: Word): boolean => [word].flat().some((one) => {
  const sought = plain(one);
  return new RegExp(`${/^\d/u.test(sought) ? '(?<!\\d|\\d\\.)' : ''}${sought.replace(/[$()*+.?[\\\]^{|}]/gu, '\\$&')}${/\d$/u.test(sought) ? '(?!\\d)' : ''}${/\d$/u.test(sought) && !/^(?:19|20)\d\d$/u.test(sought) ? '(?!\\.\\d)' : ''}`, 'u').test(text);
});

/** What a board is to show once the follow-up is done to it: what that asks, and the words of the first drawing that it leaves. */
export function followUp({ id, title, set, loose, words, links, inside, then }: Task & { then: Then }): Task {
  const { gone = [], cut, ...asks } = then;
  const stays = (word: Word) => ![...gone, ...then.absent ?? []].some((away) => [word].flat().some((one) => has(plain(one), away)));
  const all = [...words.filter(stays), ...then.words];
  const once = <T>(said: T[]) => [...new Map(said.map((one) => [JSON.stringify(one), one])).values()];
  const still = cut && (links ?? []).filter((link) => link.every(stays) && !cut.some((away) => JSON.stringify(away) === JSON.stringify(link)));
  // What was to be in a frame is to be there still, unless it goes, or is now to be in another.
  const moved = Object.values(asks.inside ?? {}).flat();
  const held = Object.entries(inside ?? {}).filter(([name]) => stays(name)).map(([name, all]): [string, string[]] => [name, all.filter((word) => stays(word) && !moved.includes(word))]);
  const frames = new Map(held);
  for (const [name, more] of Object.entries(asks.inside ?? {})) frames.set(name, once([...frames.get(name) ?? [], ...more]));
  const within = [...frames].filter(([, all]) => all.length);
  return { ...asks, id, title, set, loose, words: once(all), ...(still ? { links: once([...still, ...asks.links ?? []]) } : {}), ...(within.length ? { inside: Object.fromEntries(within) } : {}) };
}

function judge(task: Task, board: Board, sized: Set<string>, { nodes, lines }: Drawn): Omit<Record<Check, string[]>, 'board'> {
  const items = new Map(board.items.map((item) => [item.id, item]));
  const kind = (id: string) => items.get(id)!.kind;
  const line = (id: string) => items.get(id) as Line;
  const labels = lines.map(({ label: own }) => own && { said: read(own.words).map((one) => one.said).join('\n'), box: own.box });
  /** What a reader can see of the things: the rest overlaps nothing and is in the way of nothing. */
  const there = nodes.filter((node) => node.shown);
  const said = new Map(nodes.map(({ id, words }) => [id, plain(read(words).map((one) => one.said).join('\n'))]));
  /** Those that say a word: where one has it for a line of its own that one is meant, and not another with a longer name. */
  const saying = (word: Word) => {
    const all = nodes.filter(({ id }) => has(said.get(id)!, word));
    const named = all.filter(({ id }) => said.get(id)!.split('\n').some((one) => [word].flat().some((name) => plain(name) === one)));
    return named.length ? named : all;
  };
  const things = there.filter(({ id }) => kind(id) !== 'frame');
  const frames = nodes.filter(({ id }) => kind(id) === 'frame');
  const titles = frames.flatMap(({ id, words }) => words.map((word) => ({ id, box: word.box })));
  // A line nobody sees joins nothing and is in the way of nothing. Its words are judged all the same.
  const strokes = lines.filter((one) => one.shown);

  // What is painted later lies on top.
  const depth = new Map(board.items.map((item, at) => [item.id, at]));
  /**
   * The thing an end of a line is at. A point is at what it lies on, the topmost of several: a frame only by
   * its edge, as inside it there is nothing of it to reach.
   */
  const at = (end: End): string | undefined => {
    if (typeof end === 'string') return end;
    const on = ({ box }: { box: Box }, by: number) => inside([end], box, by) > 0;
    const top = (all: Drawn['nodes']) => all.toSorted((a, b) => depth.get(b.id)! - depth.get(a.id)!)[0]?.id;
    return top(things.filter((node) => on(node, ON))) ?? top(there.filter((node) => kind(node.id) === 'frame' && on(node, ON) && !on(node, -ON)));
  };
  const joins = (id: string, node: string) => at(line(id).from) === node || at(line(id).to) === node;
  /** A plain oval, which can stand for a set or a ring and not for a thing of its own. */
  const round = (id: string) => !(items.get(id) as Node).rotate && (kind(id) === 'oval' || (kind(id) === 'ellipse' && !said.get(id)));
  const bare = (id: string) => kind(id) === 'text' || kind(id) === 'heading';
  /** Whether the words of one can be read with an oval there: none across its edge, and none under it. */
  const readable = (one: Drawn['nodes'][number], oval: Drawn['nodes'][number]) => one.words.every((word) => {
    const where = within(word.box, oval.box);
    return where === 'out' || (where === 'in' && (depth.get(one.id)! > depth.get(oval.id)! || !oval.solid));
  });
  /** Lying on each other as circles of a Venn diagram do, rings around one middle, and the words in them. */
  const meant = (a: Drawn['nodes'][number], b: Drawn['nodes'][number]): boolean => {
    const [under, over] = depth.get(a.id)! < depth.get(b.id)! ? [a, b] : [b, a];
    if (round(a.id) && round(b.id)) return (!over.solid || ringed(over.box, under.box)) && readable(a, b) && readable(b, a);
    const [words, oval] = bare(a.id) ? [a, b] : [b, a];
    return bare(words.id) && round(oval.id) && readable(words, oval) && !words.words.some((one) => oval.words.some((other) => meet(one.box, other.box)));
  };

  const overlap = pairs(there).flatMap(([a, b]) => {
    if (!meet(a.box, b.box)) return [];
    const [frame, other] = kind(a.id) === 'frame' && holds(a.box, b.box) ? [a, b] : kind(b.id) === 'frame' && holds(b.box, a.box) ? [b, a] : [];
    if (!frame) return meant(a, b) ? [] : [`${a.id} and ${b.id} overlap`];
    if (frame.words.some((word) => meet(word.box, other!.box))) return [`${other!.id} covers the title of ${frame.id}`];
    return touches(frame.box, other!.box) ? [`${other!.id} touches the edge of ${frame.id}`] : [];
  });

  const clipped = nodes.flatMap(({ id, tall, shown, words, clipped: cut }) => {
    const item = items.get(id) as Node;
    // A field at its own size is 2px taller than that already.
    // One line in the least shape that holds it changes nothing that is to be seen. Should it then meet another, that is told as such.
    const oneLine = words.length > 0 && Math.max(...words.map((word) => word.box.y + word.box.h)) - Math.min(...words.map((word) => word.box.y)) <= 24;
    const grown = shown && (SHAPED.has(item.kind) || sized.has(id)) && tall > item.h + 4 && !(oneLine && tall <= ONE_LINE) ? [`${id} had to grow from ${item.h} to ${Math.round(tall)} for its words`] : [];
    return [...grown, ...cut.map((words) => `${id}: "${words}" is cut off`)];
  });

  const through = strokes.flatMap(({ id, points }) => [
    // Along its edge is through it too. A corner that is brushed is not.
    ...[...things, ...titles].filter((node) => !joins(id, node.id) && inside(points, node.box, 1) > 4).map((node) => `line ${id} runs through ${node.id}`),
    // Under a thing at its own end it cannot be seen, nor the arrow it may end in. A side may lie 8px inside the box.
    ...things.filter((node) => joins(id, node.id) && inside(points, node.box, -10) > 4).map((node) => `line ${id} runs under ${node.id}, which it joins`),
    // Between two that are close, a line can be a hook from side to side that goes into neither.
    ...things.filter((node) => joins(id, node.id) && beside(points, node.box) > 8).map((node) => `line ${id} runs along the side of ${node.id}, which it joins`),
  ]);

  const label = lines.flatMap(({ id, points }, at) => {
    const own = labels[at];
    if (!own) return [];
    const by = [
      ...[...things, ...titles].filter((node) => meet(node.box, own.box)).map((node) => node.id),
      ...lines.filter((other, index) => index !== at && other.label && meet(other.label.box, own.box)).map((other) => `the label of ${other.id}`),
      // What is painted later lies on top of it.
      ...lines.slice(at + 1).filter((other) => other.shown && inside(other.points, own.box, -1) > 1).map((other) => `line ${other.id}`),
    ];
    // What was painted before lies under the words, and is hidden where they name it as much as their own.
    const between = lines.slice(0, at).filter((other) => other.shown && alongside(points, own.box, other.points)).map((other) => `line ${other.id}`);
    return [
      ...(by.length ? [`the label "${own.said}" of ${id} is covered by ${by.join(', ')}`] : []),
      ...(between.length ? [`the label "${own.said}" of ${id} lies across ${between.join(', ')} too, which runs beside its own`] : []),
    ];
  });

  const lying = pairs(strokes).flatMap(([a, b]) => {
    const [one, other] = [line(a.id), line(b.id)];
    // Two that fork from one thing, or meet in one, may go a way together.
    if ((JSON.stringify(one.from) === JSON.stringify(other.from)) !== (JSON.stringify(one.to) === JSON.stringify(other.to))) return [];
    return along(a.points, b.points) > 16 ? [`lines ${a.id} and ${b.id} lie on each other`] : [];
  });

  const knotted = strokes.flatMap(({ id, points, label: own }) => {
    // What lies under its own words, or under what it joins, is not seen.
    const over = [...(own ? [own.box] : []), ...things.filter((node) => joins(id, node.id)).map((node) => node.box)];
    return knots(points).some((point) => !over.some((box) => inside([point], box, 0))) ? [`line ${id} doubles back on itself`] : [];
  });

  /** For what stands beside a field, its place up and down is that of the box one types in: the name over it is not. */
  const level = (one: Drawn['nodes'][number], other: Drawn['nodes'][number]): Box => {
    const beside = one.box.x + one.box.w <= other.box.x + 1 || other.box.x + other.box.w <= one.box.x + 1;
    const middle = other.box.y + other.box.h / 2;
    const control = (GROUPS.interface as readonly string[]).includes(kind(other.id)) && other.box.h <= one.box.h + 1;
    return one.input && beside && control && middle > one.box.y && middle < one.box.y + one.box.h ? one.input : one.box;
  };
  /**
   * Where a thing can be seen to begin, end or have its middle, one way, by its place along it. Without a
   * border or ground round it, that is where its words are: they reach the edges of its box that they are set
   * to, and no others.
   */
  const guides = ({ box, seen, framed }: Drawn['nodes'][number], at: 'x' | 'y', size: 'w' | 'h'): Map<number, number> => {
    const from = framed || Math.abs(seen[at] - box[at]) <= 2.5;
    const to = framed || Math.abs(seen[at] + seen[size] - box[at] - box[size]) <= 2.5;
    const own = framed ? box : seen;
    return new Map((from && to ? [0, 0.5, 1] : from ? [0] : to ? [1] : [0.5]).map((part) => [part, own[at] + own[size] * part]));
  };
  const align = pairs(there.filter(({ id }) => !task.loose?.includes(id))).flatMap(([a, b]) => {
    if (holds(a.box, b.box) || holds(b.box, a.box) || apart(a.box, b.box) > NEAR) return [];
    // A frame and what is beside it line up by their edges. Nobody sees where the middle of a frame is.
    const parts = (kind(a.id) === 'frame') === (kind(b.id) === 'frame') ? [0, 0.5, 1] : [0, 1];
    return ([['x', 'w'], ['y', 'h']] as const).flatMap(([at, size]) => {
      const [one, other] = at === 'y' ? [level(a, b), level(b, a)] : [a.box, b.box];
      // Further off is meant to be elsewhere, but not right beside the box one types in.
      const typed = one !== a.box || other !== b.box;
      const whole = (box: Box) => new Map([0, 0.5, 1].map((part) => [part, box[at] + box[size] * part]));
      /** By how much they miss, where that is little enough to look like a mistake and enough to be seen. */
      const miss = (mine: Map<number, number>, theirs: Map<number, number>) => {
        const off = Math.round(Math.min(...parts.flatMap((part) => (mine.has(part) && theirs.has(part) ? [Math.abs(mine.get(part)! - theirs.get(part)!)] : []))));
        return off > UNSEEN && (typed ? off < Infinity : off <= 8) ? off : null;
      };
      // By their boxes, and by what is seen of them: the edge of a box that nothing is drawn on misses nothing.
      if (miss(whole(one), whole(other)) === null) return [];
      const off = miss(one === a.box ? guides(a, at, size) : whole(one), other === b.box ? guides(b, at, size) : whole(other));
      return off === null ? [] : [`${a.id} and ${b.id} are ${off}px off in ${at}`];
    });
  });

  const written = [...said.values(), ...labels.map((own) => plain(own?.said ?? ''))].join('\n');
  const words = task.words.filter((word) => !has(written, word)).map((word) => `"${[word].flat()[0]}" is not to be seen`);

  const named = new Set((task.links ?? []).flat().flatMap((word) => saying(word).map(({ id }) => id)));
  const ways = strokes.map(({ id }) => line(id)).flatMap((one) => {
    const [from, to, head] = [at(one.from), at(one.to), one.head];
    if (from === undefined || to === undefined) return [];
    return head === false ? [[from, to], [to, from]] as const : [[from, to]] as const;
  });
  const reaches = (from: string, to: string) => {
    const targets = new Set(saying(to).map(({ id }) => id));
    const queue = saying(from).map(({ id }) => id);
    const seen = new Set(queue);
    for (const at of queue) {
      for (const [one, next] of ways) {
        if (one !== at) continue;
        // Before what was seen is left out: where one name is part of the other, the target is among the first.
        if (next !== at && targets.has(next)) return true;
        if (seen.has(next)) continue;
        seen.add(next);
        if (!named.has(next)) queue.push(next);
      }
    }
    return false;
  };
  const links = [
    ...(task.links ?? []).filter(([from, to]) => !reaches(from!, to!)).map(([from, to]) => `no line from ${from} to ${to}`),
    ...(task.unlinked ?? []).filter(([from, to]) => ways.some(([a, b]) => has(said.get(a) ?? '', from!) && has(said.get(b) ?? '', to!))).map(([from, to]) => `${from} still leads straight to ${to}`),
  ];

  const saved = new Map(board.items.map((item) => [item.id, item as unknown as Record<string, unknown>]));
  const kept = (task.seed ? boardFrom(JSON.stringify({ board: 1, items: task.seed })).items : []).flatMap((was) => {
    const may = new Set([...task.may?.[was.id] ?? [], ...task.may?.['*'] ?? []]);
    const now = saved.get(was.id);
    if (!now) return may.has('gone') ? [] : [`${was.id} was removed`];
    const before = was as unknown as Record<string, unknown>;
    return ['kind', 'x', 'y', 'w', 'h', 'text', 'tone', 'from', 'to', 'head']
      .filter((field) => !may.has(field) && JSON.stringify(before[field]) !== JSON.stringify(now[field]))
      .map((field) => `${was.id}: its ${field} was changed`)
      // However it was made so: what is not seen is not there to a reader.
      .concat(was.kind === 'line' && lines.some((one) => one.id === was.id && !one.shown) ? [`${was.id}: it cannot be seen now`] : []);
  });

  /** Whether each comes further on than the one before, going one way. */
  const inOrder = (way: 'x' | 'y') => {
    let last = -Infinity;
    return (task.order ?? []).every((word) => {
      const next = nodes.flatMap(({ words: all }) => read(all)).filter((one) => has(plain(one.said), word)).map(({ box }) => (way === 'x' ? box.x + box.w / 2 : box.y + box.h / 2)).filter((at) => at > last + 1);
      last = Math.min(...next);
      return next.length > 0;
    });
  };
  const centre = ({ box }: { box: Box }) => box.x + box.w / 2;
  /** What stands over all else in it: the first line of a column, whose others are its cards. */
  const headOf = (id: string) => (kind(id) === 'kanban' ? said.get(id)!.split('\n')[0]! : said.get(id)!);
  const heads = Object.keys(task.columns ?? {}).flatMap((name) => saying(name).filter(({ id }) => has(headOf(id), name)).toSorted((a, b) => a.box.y - b.box.y).slice(0, 1).map((node) => ({ name, node })));
  const asked = [
    ...Object.entries(task.tones ?? {}).filter(([id, tone]) => (items.get(id) as Node | undefined)?.tone !== tone).map(([id, tone]) => `${id} is not ${tone}`),
    ...(task.absent ?? []).filter((word) => has(written, word)).map((word) => `"${word}" is still there`),
    ...(task.kinds ?? []).filter((wanted) => !nodes.some(({ id, shown }) => shown && kind(id) === wanted)).map((wanted) => `there is no ${wanted}`),
    ...Object.entries(task.inside ?? {}).flatMap(([title, all]) => all
      .filter((word) => !saying(word).some((node) => frames.some((frame) => frame !== node && has(said.get(frame.id)!, title) && holds(frame.box, node.box))))
      .map((word) => `${word} is not in the frame ${title}`)),
    ...Object.entries(task.columns ?? {}).flatMap(([name, all]) => all
      .filter((word) => !saying(word).some((node) => {
        if (has(headOf(node.id), name)) return true;
        if (kind(node.id) === 'kanban') return false;
        const [nearest] = heads.toSorted((a, b) => Math.abs(centre(a.node) - centre(node)) - Math.abs(centre(b.node) - centre(node)));
        return nearest?.name === name && node.box.y >= nearest.node.box.y;
      }))
      .map((word) => `${word} is not in the column ${name}`)),
    ...(task.order && !inOrder('x') && !inOrder('y') ? [`not in the order ${task.order.map((word) => [word].flat()[0]).join(', ')}`] : []),
    // Past its title, a line of a timeline without a date is one of its events, and reads as one that lost it.
    ...nodes.flatMap(({ id, shown, undated }) => (undated === null || !shown ? [] : [`"${undated}" stands first in ${id} as an event without a date`])),
  ];

  return { overlap, clipped, through, label, lines: [...lying, ...knotted], align, words, links, kept, asked };
}

// --- Drawing --------------------------------------------------------------------------------------

/** Whether a reader on this computer would be sent the site's Chinese letters. The scoring page has no site to take them from. */
export async function noLetters(page: Page): Promise<boolean> {
  await page.evaluate(fitted);
  return page.evaluate(() => Boolean(document.querySelector('link[href$="/face-han.css"]')));
}

export interface Scorer {
  /** `codes`: the boards that stand in the task's post. Gives what is wrong, and the picture that was measured. */
  score: (task: Task, codes: string[]) => Promise<{ found: Found; png: Buffer | null }>;
  close: () => Promise<void>;
}

export async function openScorer(): Promise<Scorer> {
  // The script of the page a reader is given, built as `packages/widgets/parts/build.ts` builds it.
  const entry = join(import.meta.dirname, '../../packages/widgets/parts/board.ts');
  const { stdout: script } = await promisify(execFile)('bun', ['build', entry, '--target=browser', '--format=iife', '--loader=.woff2:dataurl', '--loader=.css:text'], { maxBuffer: 64 * 1024 * 1024 });
  // `CHROMIUM`: another browser than the one Playwright came with.
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const first = await browser.newPage();
  if (await noLetters(first)) console.warn('This computer has no Chinese letters of its own: Chinese is not measured as a reader sees it. Install Noto Sans CJK SC.');
  await first.close();

  async function drawn(board: Board): Promise<{ seen: Drawn; png: Buffer }> {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      // As wide as the board, so that it is not made smaller.
      const across = board.items.flatMap((item) => (item.kind === 'line' ? [] : [(item as Node).x, (item as Node).x + (item as Node).w]));
      const wide = Math.max(0, ...across) - Math.min(0, ...across) + 200;
      await page.setViewportSize({ width: Math.round(Math.min(4000, Math.max(600, wide))), height: 800 });
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head><body><div class="inkboard"></div></body></html>');
      // An html thing is a box here: it is not measured, and its frame brings this Chromium down on a page without a site.
      const items = board.items.map((item) => (item.kind === 'html' ? { ...item, kind: 'rect', text: '' } : item));
      await page.evaluate((given) => { Object.assign(window, { __board: given }); }, { ...board, items });
      await page.addScriptTag({ content: script });
      await page.waitForFunction((count) => document.querySelectorAll('.x6-cell[data-cell-id]').length === count && document.fonts.status === 'loaded', board.items.length, { timeout: 15_000 });
      return { seen: await page.evaluate(measure), png: await page.screenshot({ fullPage: true }) };
    } finally {
      await page.close();
    }
  }

  return {
    async score(task, codes) {
      const nothing = (why: string[]) => ({ found: Object.fromEntries(CHECKS.map((check) => [check, check === 'board' ? why : null])) as Found, png: null });
      const boards: Board[] = [];
      /** Of each board, the things that were given a height of their own. */
      const heights = new Map<Board, Set<string>>();
      for (const code of codes) {
        try { boards.push(boardFrom(code)); } catch (error) { return nothing([`the board is invalid: ${(error as Error).message}`]); }
        heights.set(boards.at(-1)!, new Set((JSON.parse(code) as { items: { id: string; h?: number }[] }).items.flatMap((item) => (item.h === undefined ? [] : [item.id]))));
      }
      // Of several, the one that has most of what was there.
      const shared = (board: Board) => board.items.filter((item) => task.seed?.some((was) => was.id === item.id)).length;
      const [board] = boards.toSorted((a, b) => shared(b) - shared(a) || b.items.length - a.items.length);
      if (!board?.items.length) return nothing([board ? 'the board is empty' : 'there is no board']);
      const { seen, png } = await drawn(board);
      const problems = [
        ...(boards.length > 1 ? [`${boards.length} boards where one was asked for`] : []),
        // What runs in a frame of its own cannot be measured, so it is not passed.
        ...board.items.filter((item) => item.kind === 'html').map((item) => `${item.id} is html, which is not measured`),
      ];
      return { found: { board: problems, ...judge(task, board, heights.get(board)!, seen) }, png };
    },
    close: () => browser.close(),
  };
}
