// An agent does not see the board it draws. What would look wrong on it is said
// in words, with every board it puts together or changes, so that it can mend
// it: and what it says of an item that no item has is refused by its name.

import { unreadRows } from '../kinds/charts.ts';
import { facing, gaps, holds, labelPlace, labelSize, lengthOf, type Box, type Hold, type Point } from '../routes.ts';
import { LINE_LOOKS, LOOKS } from '../looks.ts';
import { BoardError, boardFrom, isBoard, isFree, type Board, type Line, type Node, type Side } from '../board.ts';
import { byTemml } from '../../../text/src/temml.ts';
import { tall } from './measure.ts';

// --- What is not known of it ----------------------------------------------------------------------

const NODE = ['id', 'kind', 'x', 'y', 'w', 'h', 'text', 'tone', ...LOOKS];
const LINE = ['id', 'kind', 'from', 'to', 'fromSide', 'toSide', 'text', 'tone', 'head', 'dashed', ...LINE_LOOKS];
const BOARD = ['board', 'id', 'items', 'parts'];
const PART = ['html', 'w', 'h'];

const plain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
function only(said: Record<string, unknown>, known: string[], what: string): void {
  const strange = Object.keys(said).filter((name) => !known.includes(name));
  if (strange.length) throw new BoardError(`${what} has no ${strange.map((name) => `"${name.slice(0, 40)}"`).join(', ')}. It has: ${known.join(', ')}`);
}

/** Refuses a field that nothing would be made of. `kindOf`: what one that is on the board already is. */
export function checkFields(said: unknown, kindOf: (id: string) => string | undefined = () => undefined): void {
  // With neither, it is not this shape at all, which is said as a whole elsewhere.
  if (!plain(said) || (!Array.isArray(said.items) && !said.parts)) return;
  only(said, BOARD, 'A board');
  for (const [name, part] of Object.entries(plain(said.parts) ? said.parts : {})) if (plain(part)) only(part, PART, `Part "${name}"`);
  for (const item of Array.isArray(said.items) ? said.items : []) {
    if (!plain(item) || typeof item.id !== 'string') continue;
    const kind = typeof item.kind === 'string' ? item.kind : kindOf(item.id);
    const known = kind === 'line' ? LINE : kind === 'html' ? [...NODE, 'code'] : kind === 'path' ? [...NODE, 'd', 'view'] : kind ? NODE : [...new Set([...NODE, ...LINE, 'code', 'd', 'view'])];
    only(item, [...known, 'gone'], kind === 'line' ? `Line "${item.id}"` : `Item "${item.id}"`);
  }
}

/** The longest list among what stands in fences, a board before any other, or the whole of it. */
const listIn = (said: string): string => [...said.matchAll(/^(`{3,}|~{3,})(?![`~])[^\n]*\n([\s\S]*?)\n\1[ \t]*$/gmu)]
  .map(([, , inside]) => inside!).filter((inside) => inside.trimStart().startsWith('{')).toSorted((a, b) => Number(isBoard(b)) - Number(isBoard(a)) || b.length - a.length)[0] ?? said;

/** What an agent meant for a board, where its code is one: also one that does not say so, with its items or a flowchart. */
export function boardSaid(said: string): Record<string, unknown> | null {
  const inside = listIn(said).trim();
  if (!inside.startsWith('{')) return null;
  let board: unknown;
  // Broken as it is, the maker says what is wrong with it.
  try { board = JSON.parse(inside); } catch { return null; }
  return plain(board) && (Array.isArray(board.items) || board.mermaid !== undefined || board.svg !== undefined) ? board : null;
}

/** Code as an agent gave it, ready to be made: a board that does not say it is one is told so. */
export function checkedCode(said: string): string {
  const board = boardSaid(said);
  if (!board) return said;
  if (board.board !== 1) throw new BoardError('A board begins {"board":1,"items":[…]}: "board":1 is missing');
  checkFields(board);
  // It is known by its first name.
  return JSON.stringify({ board: 1, ...board });
}

/** What only says where things are to go, which place.ts reads and takes out. */
function withoutPlacing(change: unknown): unknown {
  if (!plain(change)) return change;
  const { mermaid: _, layout: __, arrange: ___, svg: ____, ...rest } = change;
  if (!Array.isArray(change.items)) return rest;
  return { ...rest, items: change.items.map((item) => {
    if (!plain(item)) return item;
    const { in: _in, layout: _layout, ...one } = item;
    return one;
  }) };
}

/** For a change to the board `now` is the code of. Says what was to be taken away and was not there. */
export function checkChange(change: unknown, now: string): string[] {
  const kinds = new Map(boardFrom(now).items.map((item) => [item.id, item.kind]));
  checkFields(withoutPlacing(change), (id) => kinds.get(id));
  const items = plain(change) && Array.isArray(change.items) ? change.items : [];
  return items.flatMap((item) => (plain(item) && item.gone === true && typeof item.id === 'string' && !kinds.has(item.id) ? [`There was no item "${item.id}" to take away.`] : []));
}

// --- How tall ---------------------------------------------------------------------------------------

/** About how many points of the board a line of words takes. */
export const long = (text: string) => lengthOf(text, 14, 7.3, 4);
/** How many lines it takes at this width, about. */
export const lines = (said: string[], width: number, scale = 1) => said.reduce((sum, line) => sum + Math.max(1, Math.ceil((long(line) * scale) / Math.max(14, width))), 0);

/** How much larger than usual its words are set, where it says. Smaller ones count as usual: a box a little too large looks fine. */
export const larger = (fontSize: unknown): number => (typeof fontSize === 'number' ? Math.max(1, fontSize / 14) : 1);

/** A thing as it will stand: no smaller than its words ask. */
export function standing(item: Node): Box {
  const { x, y, w, h, kind, text = '', radius } = item;
  if (isFree(item)) return { x, y, w, h, kind, radius };
  // Larger words are the usual ones seen from closer by.
  const scale = larger(item.fontSize);
  return { x, y, w, h: Math.max(h, Math.ceil(tall(kind, text, w / scale, radius === undefined ? radius : radius / scale) * scale)), kind, radius };
}

// --- What would look wrong -------------------------------------------------------------------------

/** By more than this two are on one another, and not only touching. */
const TOUCH = 4;
const on = (a: Box, b: Box) => gaps(a, b).every((room) => room < -TOUCH);
const covers = (a: Box, b: Box) => a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;

// --- Where the words of lines stand -----------------------------------------------------------------

/** Where a line takes hold of a side, and which way it leaves it. */
function port({ x, y, w, h }: Box, { side, by }: Hold): { at: Point; out: Point } {
  if (side === 'left' || side === 'right') return { at: { x: side === 'left' ? x : x + w, y: y + h / 2 + by }, out: { x: side === 'left' ? -1 : 1, y: 0 } };
  return { at: { x: x + w / 2 + by, y: side === 'top' ? y : y + h }, out: { x: 0, y: side === 'top' ? -1 : 1 } };
}
/** How far before the side it is to reach a line of right angles turns, as it is drawn. */
const TURN = 24;

/**
 * About the way a line goes between two things: straight, round one corner, or across and over with the turn near its
 * end. Null where the sides it is held by ask for more than that, which only the drawing finds out.
 */
function way(from: { at: Point; out: Point }, to: { at: Point; out: Point }): Point[] | null {
  const [a, b] = [from.at, to.at];
  const ahead = (b.x - a.x) * from.out.x + (b.y - a.y) * from.out.y;
  const entered = (a.x - b.x) * to.out.x + (a.y - b.y) * to.out.y;
  if (ahead < 0 || entered < 0) return null;
  const level = from.out.x !== 0;
  // Into a side that is at right angles to the one it left.
  if (level !== (to.out.x !== 0)) return [a, level ? { x: b.x, y: a.y } : { x: a.x, y: b.y }, b];
  if (from.out.x === to.out.x && from.out.y === to.out.y) return null;
  if (Math.abs(level ? b.y - a.y : b.x - a.x) < 1) return [a, b];
  const turn = ahead - Math.min(TURN, ahead / 2);
  const [first, second] = level ? [{ x: a.x + from.out.x * turn, y: a.y }, { x: a.x + from.out.x * turn, y: b.y }] : [{ x: a.x, y: a.y + from.out.y * turn }, { x: b.x, y: a.y + from.out.y * turn }];
  return [a, first, second, b];
}

/** The place so far along a way. */
function along(points: Point[], ratio: number): Point {
  const pieces = points.slice(1).map((end, at) => Math.hypot(end.x - points[at]!.x, end.y - points[at]!.y));
  let left = ratio * pieces.reduce((sum, piece) => sum + piece, 0);
  const at = pieces.findIndex((piece) => (left <= piece ? true : (left -= piece, false)));
  if (at < 0) return points.at(-1)!;
  const [a, b] = [points[at]!, points[at + 1]!];
  const part = pieces[at] ? left / pieces[at] : 0;
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

/**
 * Two lines whose words would be printed over each other. The drawing puts the words of each where no thing and no words
 * before it lie, along the line or beside it (draw.ts), so this is what is left where there was no such place.
 * Said of those that leave or reach one side together, or are both straight: there the way is known.
 */
function* overprinted(lines: readonly Line[], boxes: Map<string, Box>): Generator<[Line, Line]> {
  const held = holds(lines, boxes);
  const inTheWay = [...boxes.values()].filter((box) => box.kind !== 'frame');
  const placed: { line: Line; words: Box; straight: boolean; ends: string[] }[] = [];
  for (const line of lines) {
    if (!line.text || typeof line.from !== 'string' || typeof line.to !== 'string') continue;
    const [a, b] = [boxes.get(line.from), boxes.get(line.to)];
    if (!a || !b) continue;
    const side = (own: Box, other: Box, said: Side | undefined) => said ?? facing(own, other);
    const [out, into] = [side(a, b, line.fromSide), side(b, a, line.toSide)];
    if (!out || !into) continue;
    const points = way(port(a, { side: out, by: held.get(line.id)?.from?.by ?? 0 }), port(b, { side: into, by: held.get(line.id)?.to?.by ?? 0 }));
    if (!points) continue;
    const size = labelSize(line.text);
    const { distance, offset = { x: 0, y: 0 } } = labelPlace((ratio) => along(points, ratio), size, inTheWay);
    const at = along(points, distance);
    const words: Box = { x: at.x + offset.x - size[0] / 2, y: at.y + offset.y - size[1] / 2, w: size[0], h: size[1] };
    const one = { line, words, straight: points.length === 2, ends: [`${line.from} ${out}`, `${line.to} ${into}`] };
    for (const other of placed) {
      const known = (other.straight && one.straight) || other.ends.some((end) => one.ends.includes(end));
      if (known && on(other.words, one.words)) yield [other.line, one.line];
    }
    placed.push(one);
    inTheWay.push(words);
  }
}

/** As many as are of use at once. */
const MOST = 10;
/** Wider than this, a board in an article is shrunk until its words are hard to read. */
const WIDEST = 1200;

function* wrong(board: Board): Generator<string> {
  const nodes = board.items.filter((item): item is Node => item.kind !== 'line');
  const things = nodes.filter((item) => item.kind !== 'frame' && !isFree(item)).map((item) => ({ item, box: standing(item) }));
  for (const [at, under] of things.entries()) {
    for (const over of things.slice(at + 1)) {
      // What was put wholly on another, as a tag on a card, is meant to be there.
      if (!on(under.box, over.box) || (covers(under.item, over.item) && !covers(over.item, under.item))) continue;
      if (on(under.item, over.item)) { yield `"${over.item.id}" lies on "${under.item.id}" and hides part of it: move one of them.`; continue; }
      const [top, low] = under.box.y <= over.box.y ? [under, over] : [over, under];
      yield `"${top.item.id}" grows to about ${top.box.h} high for its words and runs into "${low.item.id}": put "${low.item.id}" at y ${top.box.y + top.box.h + 24} or lower.`;
    }
  }
  for (const frame of nodes.filter((item) => item.kind === 'frame')) {
    for (const { item, box } of things) {
      if (covers(frame, item) && !covers(frame, box)) yield `"${item.id}" grows past the foot of its frame "${frame.id}": make "${frame.id}" at least ${box.y + box.h + 16 - frame.y} high.`;
    }
  }

  const boxes = new Map(nodes.map((item) => [item.id, standing(item)]));
  const lineList = board.items.filter((item): item is Line => item.kind === 'line');
  const seen = new Map<string, string>();
  for (const line of lineList) {
    const way = JSON.stringify([line.from, line.to, line.fromSide, line.toSide]);
    const twin = seen.get(way);
    if (twin) yield `Lines "${twin}" and "${line.id}" join the same two the same way and lie on each other: keep one, with both their words.`;
    seen.set(way, line.id);
    const [a, b] = [line.from, line.to].map((end) => (typeof end === 'string' ? boxes.get(end) : undefined));
    if (!line.text || !a || !b || line.fromSide || line.toSide) continue;
    const side = facing(a, b);
    if (!side) continue;
    const sideways = side === 'left' || side === 'right';
    const room = gaps(a, b)[sideways ? 0 : 1];
    const need = labelSize(line.text)[sideways ? 0 : 1] + 8;
    if (room < need) yield `The words of line "${line.id}" need about ${need} between "${String(line.from)}" and "${String(line.to)}", which have ${Math.max(0, Math.round(room))}: move them apart or say it shorter.`;
  }

  for (const [one, other] of overprinted(lineList, boxes)) {
    yield `The words of lines "${one.id}" and "${other.id}" are printed over each other: let them leave by sides of their own ("fromSide", "toSide"), move what they join further apart, or say one shorter.`;
  }

  for (const item of nodes) {
    for (const row of unreadRows(item.kind, item.text ?? '')) yield `"${item.id}": no number can be read in the row "${row.slice(0, 60)}", which shows "—": write "label: number", or a number in each cell.`;
    if (item.kind === 'formula' && item.text?.trim() && byTemml(item.text.trim(), true) === null) yield `"${item.id}": the formula does not parse and is shown as written.`;
  }

  const across = nodes.length ? Math.max(...nodes.map((item) => item.x + item.w)) - Math.min(...nodes.map((item) => item.x)) : 0;
  if (across > WIDEST) yield `The board is ${across} wide: an article shrinks it to about 800, and its words with it. Lay it out downwards, within about 900.`;
}

/** What would look wrong on a board, a sentence each. */
export function boardNotes(board: Board): string[] {
  // Only counted past those: of things that all lie on one another there is one for every two.
  const some: string[] = [];
  let more = 0;
  for (const one of wrong(board)) if (some.length < MOST) some.push(one); else more += 1;
  return more ? [...some, `And ${more} more like these.`] : some;
}

/** For an answer: the notes of the board that `code` is, where it is one and there is anything to say. */
export function noted(code: string | null, more: string[] = []): { notes?: string[] } {
  const notes = [...more, ...(code && isBoard(code) ? boardNotes(boardFrom(code)) : [])];
  return notes.length ? { notes } : {};
}
