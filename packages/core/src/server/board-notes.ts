// An agent does not see the board it draws. What would look wrong on it is said
// in words, with every board it puts together or changes, so that it can mend
// it: and what it says of an item that no item has is refused by its name.

import { columns, tableRows } from '../../../widgets/src/board-kinds/content.ts';
import { unreadRows } from '../../../widgets/src/board-kinds/charts.ts';
import { facing, gaps, labelSize, type Box } from '../../../widgets/src/board-routes.ts';
import { boardFrom, isBoard, type Board, type Line, type Node } from '../../../widgets/src/board.ts';
import { codeIn } from '../../../widgets/src/code.ts';
import { byTemml } from '../../../text/src/temml.ts';
import { Mistake } from './mistake.ts';

// --- What is not known of it ----------------------------------------------------------------------

const NODE = ['id', 'kind', 'x', 'y', 'w', 'h', 'text', 'tone'];
const LINE = ['id', 'kind', 'from', 'to', 'fromSide', 'toSide', 'text', 'tone', 'head', 'dashed'];
const BOARD = ['board', 'id', 'items', 'parts'];
const PART = ['html', 'w', 'h'];

const plain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
function only(said: Record<string, unknown>, known: string[], what: string): void {
  const strange = Object.keys(said).filter((name) => !known.includes(name));
  if (strange.length) throw new Mistake(`${what} has no ${strange.map((name) => `"${name.slice(0, 40)}"`).join(', ')}. It has: ${known.join(', ')}.`);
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
    const known = kind === 'line' ? LINE : kind === 'html' ? [...NODE, 'code'] : kind ? NODE : [...new Set([...NODE, ...LINE, 'code'])];
    only(item, [...known, 'gone'], kind === 'line' ? `Line "${item.id}"` : `Item "${item.id}"`);
  }
}

/** What an agent meant for a board, where its code is one: also one that does not say so, with its items or a flowchart. */
export function boardSaid(said: string): Record<string, unknown> | null {
  // One that does not say it is a board is not known for code, fence and all.
  const inside = codeIn(said).trim().replace(/^```[\w-]*\n/u, '').replace(/\n```$/u, '').trim();
  if (!inside.startsWith('{')) return null;
  let board: unknown;
  // Broken as it is, the maker says what is wrong with it.
  try { board = JSON.parse(inside); } catch { return null; }
  return plain(board) && (Array.isArray(board.items) || board.mermaid !== undefined) ? board : null;
}

/** Code as an agent gave it, ready to be made: a board that does not say it is one is told so. */
export function checkedCode(said: string): string {
  const board = boardSaid(said);
  if (!board) return said;
  if (board.board !== 1) throw new Mistake('A board begins {"board":1,"items":[…]}: "board":1 is missing.');
  checkFields(board);
  // It is known by its first name.
  return JSON.stringify({ board: 1, ...board });
}

/** What only says where things are to go, which board-place.ts reads and takes out. */
function withoutPlacing(change: unknown): unknown {
  if (!plain(change)) return change;
  const { mermaid: _, layout: __, arrange: ___, ...rest } = change;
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

const WIDE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/u;
/** About how many points of the board a line of words takes. */
export const long = (text: string) => [...text].reduce((sum, letter) => sum + (WIDE.test(letter) ? 14 : letter === ' ' ? 4 : 7.3), 0);
/** How many lines it takes at this width, about. */
export const lines = (said: string[], width: number, scale = 1) => said.reduce((sum, line) => sum + Math.max(1, Math.ceil((long(line) * scale) / Math.max(14, width))), 0);
const said = (all: string[]) => all.map((line) => line.trim()).filter(Boolean);

/** How high each has to be for its words, as board-draw.ts would find by looking. What is not here keeps the height it has. */
const HIGH: Record<string, (item: Node, all: string[]) => number> = {
  rect: ({ w }, all) => lines(all, w - 26) * 20 + 18,
  rounded: ({ w }, all) => lines(all, w - 26) * 20 + 18,
  terminal: ({ w }, all) => lines(all, w - 2 * Math.min(24, w / 5)) * 20 + 18,
  parallelogram: ({ w }, all) => lines(all, w - 2 * Math.min(20, w / 5)) * 20 + 18,
  hexagon: ({ w }, all) => lines(all, w - 2 * Math.min(24, w / 5)) * 20 + 18,
  ellipse: ({ w }, all) => (lines(all, w * 0.72) * 20) / 0.66,
  diamond: ({ w }, all) => (lines(all, w * 0.58) * 20) / 0.4,
  cylinder: ({ w }, all) => lines(all, w - 24) * 20 + 44,
  document: ({ w }, all) => lines(all, w - 24) * 20 + 28,
  note: ({ w }, all) => lines(all, w - 32) * 20 + 32,
  actor: ({ w }, all) => 56 + 2 * lines(all, w) * 20,
  text: ({ w }, all) => lines(all, w) * 20,
  heading: ({ w }, all) => lines(all, w, 1.43) * 28,
  callout: ({ w }, all) => lines(all, w - 32) * 20 + 24,
  card: ({ w }, all) => lines(all, w - 34) * 20 + (all.length > 1 ? 30 : 26),
  stat: ({ w }, all) => 62 + lines(all.slice(1), w - 34) * 20,
  person: ({ w }, all) => lines(all, w - 80) * 20 + 26,
  list: (_item, all) => 44 + (all.length - 1) * 32,
  checklist: ({ w }, all) => 22 + lines(all, w - 56) * 24,
  code: ({ w }, all) => lines(all, w - 34, 1.07) * 20 + 26,
  quote: ({ w }, all) => lines(all, w - 34, 1.07) * 24 + 16,
  kanban: ({ w }, all) => {
    const cards = said(all.slice(1));
    return 38 + cards.reduce((sum, card) => sum + lines([card], w - 44) * 20 + 22, cards.length ? 4 : 0);
  },
  timeline: ({ w }, all) => said(all).reduce((sum, line) => {
    const at = line.search(/[|｜]/u);
    return sum + lines([line.slice(at + 1)], w - (at < 0 ? 20 : 28 + Math.min(long(line.slice(0, at)), w * 0.4))) * 20 + 12;
  }, -12),
  funnel: (_item, all) => said(all).length * 34 + 24,
  progress: (_item, all) => said(all).length * 36 + 20,
  pie: (_item, all) => said(all).length * 20 + 36,
  table: ({ w }, all) => {
    const rows = tableRows(all.join('\n'));
    if (!rows.length) return 0;
    const wide = columns(rows, w);
    return rows.reduce((sum, row, at) => sum + Math.max(at ? 28 : 32, lines2(row, wide, w) * 20 + 8), 2);
  },
};
/** Of a row, the lines of the cell that takes most. */
const lines2 = (row: string[], wide: number[], w: number) => Math.max(1, ...row.map((cell, at) => lines([cell], (w * wide[at]!) / 100 - 24)));

/** A thing as it will stand: no smaller than its words ask. */
export function standing(item: Node): Box {
  const need = item.text ? HIGH[item.kind]?.(item, item.text.split('\n')) ?? 0 : 0;
  return { x: item.x, y: item.y, w: item.w, h: Math.max(item.h, Math.ceil(need)), kind: item.kind };
}

// --- What would look wrong -------------------------------------------------------------------------

/** By more than this two are on one another, and not only touching. */
const TOUCH = 4;
const on = (a: Box, b: Box) => gaps(a, b).every((room) => room < -TOUCH);
const covers = (a: Box, b: Box) => a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;
/** As many as are of use at once. */
const MOST = 10;
/** Wider than this, a board in an article is shrunk until its words are hard to read. */
const WIDEST = 1200;

function* wrong(board: Board): Generator<string> {
  const nodes = board.items.filter((item): item is Node => item.kind !== 'line');
  const things = nodes.filter((item) => item.kind !== 'frame').map((item) => ({ item, box: standing(item) }));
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

  for (const item of nodes) {
    for (const row of unreadRows(item.kind, item.text ?? '')) yield `"${item.id}": no number can be read in the row "${row.slice(0, 60)}", which shows "—": write "label: number".`;
    if (item.kind === 'formula' && item.text?.trim() && byTemml(item.text.trim(), true) === null) yield `"${item.id}": the formula does not parse and is shown as written.`;
  }

  const across = nodes.length ? Math.max(...nodes.map((item) => item.x + item.w)) - Math.min(...nodes.map((item) => item.x)) : 0;
  if (across > WIDEST) yield `The board is ${across} wide: an article shrinks it to about 800, and its words with it. Lay it out downwards, within about 900.`;
}

/** What would look wrong on a board, a sentence each. */
export function boardNotes(board: Board): string[] {
  const all = [...wrong(board)];
  return all.length > MOST ? [...all.slice(0, MOST), `And ${all.length - MOST} more like these.`] : all;
}

/** For an answer: the notes of the board that `code` is, where it is one and there is anything to say. */
export function noted(code: string | null, more: string[] = []): { notes?: string[] } {
  const notes = [...more, ...(code && isBoard(code) ? boardNotes(boardFrom(code)) : [])];
  return notes.length ? { notes } : {};
}
