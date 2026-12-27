// A board: a list of things on a plane, which a person and an agent both add to,
// move and take away. Its code is that list as JSON, and nothing else.
//
//   {"board":1,"items":[{"id":"a","kind":"box","x":0,"y":0,"text":"Draft"},
//                       {"id":"a-b","kind":"line","from":"a","to":"b"}]}

export const SHAPES = ['box', 'ellipse', 'diamond', 'text', 'note', 'frame', 'html'] as const;
export const TONES = ['gray', 'blue', 'green', 'yellow', 'orange', 'red'] as const;
export type Shape = (typeof SHAPES)[number];
export type Tone = (typeof TONES)[number];
/** Where a line begins or ends: at a thing, by its id, or at a point. */
export type End = string | [number, number];
/** By which side of a thing a line leaves or reaches it. Without one it takes the nearest way. */
export const SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type Side = (typeof SIDES)[number];

export interface Node { id: string; kind: Shape; x: number; y: number; w: number; h: number; text?: string; tone?: Tone; code?: string }
export interface Line { id: string; kind: 'line'; from: End; to: End; fromSide?: Side; toSide?: Side; text?: string; tone?: Tone; head?: boolean }
export type Item = Node | Line;
export interface Board { board: 1; items: Item[] }

/** How large one is that does not say. */
export const SIZES: Record<Shape, [number, number]> = { box: [160, 64], ellipse: [140, 80], diamond: [150, 100], text: [160, 32], note: [160, 120], frame: [360, 240], html: [360, 220] };
const MOST = 2000;
const FAR = 100_000;
const LONGEST = 200_000;

export class BoardError extends Error {}

const near = (value: unknown): value is number => typeof value === 'number' && Math.abs(value) <= FAR;
const plain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isEnd = (value: unknown): value is End => (typeof value === 'string' && value !== '') || (Array.isArray(value) && value.length === 2 && value.every(near));

/** One thing as it can be drawn, or what is wrong with it. Only what is known of it is taken. */
export function itemFrom(said: unknown): Item {
  if (!plain(said) || typeof said.id !== 'string' || !said.id || said.id.length > 80) throw new BoardError('Every item needs an "id", a short string');
  const { id, kind, text, tone, code } = said;
  const not = (what: string): never => { throw new BoardError(`Item "${id}": ${what}`); };
  if (text !== undefined && (typeof text !== 'string' || text.length > 10_000)) not('"text" is a string');
  if (tone !== undefined && !(TONES as readonly unknown[]).includes(tone)) not(`"tone" is one of ${TONES.join(', ')}`);
  const words = { ...(text ? { text: text as string } : {}), ...(tone ? { tone: tone as Tone } : {}) };
  if (kind === 'line') {
    if (!isEnd(said.from) || !isEnd(said.to)) not('a line needs "from" and "to", each the id of an item or [x, y]');
    const side = (key: 'fromSide' | 'toSide') => {
      if (said[key] !== undefined && !(SIDES as readonly unknown[]).includes(said[key])) not(`"${key}" is one of ${SIDES.join(', ')}`);
      return said[key] ? { [key]: said[key] as Side } : {};
    };
    return { id, kind, from: said.from as End, to: said.to as End, ...side('fromSide'), ...side('toSide'), ...words, ...(said.head === false ? { head: false } : {}) };
  }
  if (!(SHAPES as readonly unknown[]).includes(kind)) not(`"kind" is one of ${SHAPES.join(', ')}, line`);
  const [wide, high] = SIZES[kind as Shape];
  const { x, y, w = wide, h = high } = said;
  if (!near(x) || !near(y)) not('needs "x" and "y", numbers');
  if (!near(w) || !near(h) || w < 1 || h < 1) not('"w" and "h" are numbers above 0');
  if (kind === 'html' && (typeof code !== 'string' || !code.trim() || code.length > LONGEST)) not('an html item needs "code"');
  return { id, kind: kind as Shape, x: x as number, y: y as number, w: w as number, h: h as number, ...words, ...(kind === 'html' ? { code: code as string } : {}) };
}

/** Whether a text is meant to be a board. */
export const isBoard = (code: string): boolean => /^\s*\{\s*"board"\s*:/u.test(code);

function parsed(code: string): unknown[] {
  let said: unknown;
  try { said = JSON.parse(code); } catch (error) { throw new BoardError(`The board is no JSON: ${(error as Error).message}`); }
  if (!plain(said) || said.board !== 1 || !Array.isArray(said.items)) throw new BoardError('A board is {"board":1,"items":[…]}');
  return said.items;
}

/** What is whole in a list: no id twice, and no line to what is not there. */
function whole(items: Item[]): Board {
  if (items.length > MOST) throw new BoardError(`A board holds ${MOST} items at most`);
  const ids = new Set<string>();
  for (const { id } of items) {
    if (ids.has(id)) throw new BoardError(`Two items have the id "${id}"`);
    ids.add(id);
  }
  const nodes = new Set(items.filter((item) => item.kind !== 'line').map((item) => item.id));
  // A line goes with what it joined: taking a box away takes its lines.
  return { board: 1, items: items.filter((item) => item.kind !== 'line' || [item.from, item.to].every((end) => typeof end !== 'string' || nodes.has(end))) };
}

export const boardFrom = (code: string): Board => whole(parsed(code).map(itemFrom));
/** The code of a board. No `<` stands in it, so that no browser takes a part of it for a tag. */
export const boardCode = ({ items }: Board): string => JSON.stringify({ board: 1, items }).replace(/</gu, '\\u003c');

/**
 * What was said on top of a board that is there. An item with a known id is
 * changed in what is said of it and keeps the rest, a new one is added, and
 * `"gone": true` takes one away. What is not named stays as it was.
 */
export function patchBoard(before: Board, code: string): Board {
  const items = new Map<string, Item>(before.items.map((item) => [item.id, item]));
  for (const said of parsed(code)) {
    if (!plain(said) || typeof said.id !== 'string') throw new BoardError('Every item needs an "id", a short string');
    if (said.gone === true) items.delete(said.id);
    else items.set(said.id, itemFrom({ ...items.get(said.id), ...said }));
  }
  return whole([...items.values()]);
}

const same = (a: Item | undefined, b: Item | undefined) => JSON.stringify(a) === JSON.stringify(b);

/** Two changed one board. What I changed is mine, and all else is as they have it. */
export function mergeBoards(base: Board, mine: Board, theirs: Board): Board {
  const was = new Map(base.items.map((item) => [item.id, item]));
  const my = new Map(mine.items.map((item) => [item.id, item]));
  const their = new Map(theirs.items.map((item) => [item.id, item]));
  const out: Item[] = [];
  for (const item of theirs.items) {
    const now = same(was.get(item.id), my.get(item.id)) ? item : my.get(item.id);
    if (now) out.push(now);
  }
  // What only I have: what I put in, and what I changed that they took away.
  for (const item of mine.items) if (!their.has(item.id) && !same(was.get(item.id), item)) out.push(item);
  return whole(out);
}
