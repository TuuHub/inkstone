// A board: a list of things on a plane, which a person and an agent both add to,
// move and take away. Its code is that list as JSON, and nothing else.
//
//   {"board":1,"items":[{"id":"a","kind":"box","x":0,"y":0,"text":"Draft"},
//                       {"id":"a-b","kind":"line","from":"a","to":"b"}]}

import { mergeKept } from '../../merge/src/words.ts';
import { LINE_LOOKS, looksFrom, type Looks } from './board-looks.ts';

/** The components every board has, by what they are for. A board can bring more of its own, and \`html\` runs anything. */
export const GROUPS = {
  drawing: ['box', 'oval', 'path'],
  shapes: ['rect', 'rounded', 'terminal', 'ellipse', 'diamond', 'parallelogram', 'hexagon', 'cylinder', 'document', 'actor', 'frame'],
  content: ['heading', 'text', 'note', 'card', 'list', 'checklist', 'table', 'class', 'code', 'formula', 'quote', 'callout', 'image', 'qr', 'tag', 'person'],
  charts: ['bars', 'trend', 'pie', 'chart', 'progress', 'stat'],
  flows: ['steps', 'timeline', 'kanban', 'quadrant', 'funnel'],
  interface: ['button', 'segments', 'switch', 'field'],
} as const;
export type Group = keyof typeof GROUPS;
export type Part = (typeof GROUPS)[Group][number];
export const PARTS: readonly Part[] = Object.values(GROUPS).flat();
/** Those a family of its own draws (board-kinds/). */
export type Drawn = (typeof GROUPS)['drawing'][number];
export type Shape = Exclude<(typeof GROUPS)['shapes'][number], 'frame'> | 'note';
export type Content = 'checklist' | 'table' | 'class' | 'code' | 'formula' | 'quote' | 'qr' | 'image';
export type Chart = 'bars' | 'trend' | 'pie' | 'progress' | 'chart';
export type Flow = (typeof GROUPS)['flows'][number];
export const TONES = ['gray', 'blue', 'green', 'yellow', 'orange', 'red'] as const;
export type Tone = (typeof TONES)[number];
/** Where a line begins or ends: at a thing, by its id, or at a point. */
export type End = string | [number, number];
/** By which side of a thing a line leaves or reaches it. Without one it takes the nearest way. */
export const SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type Side = (typeof SIDES)[number];
/** How things that say no place are laid out, on a board or in a frame of it (core/src/server/board-place.ts). */
export const LAYOUTS = ['down', 'right', 'grid'] as const;
export type Layout = (typeof LAYOUTS)[number];

/** `kind`: one of `PARTS`, `html`, or one the board brings. */
export interface Node extends Looks { id: string; kind: string; x: number; y: number; w: number; h: number; text?: string; tone?: Tone; code?: string; d?: string; view?: [number, number] }
export interface Line extends Pick<Looks, (typeof LINE_LOOKS)[number]> { id: string; kind: 'line'; from: End; to: End; fromSide?: Side; toSide?: Side; text?: string; tone?: Tone; head?: boolean; dashed?: boolean }
export type Item = Node | Line;
/** A component a board brings: HTML that says `{title}` for the first line of the words and `{body}` for the rest. */
export interface Custom { html: string; w?: number; h?: number }
/** `id`: which board it is, however often it was changed. Those who work on it at once find each other by it. */
export interface Board { board: 1; id?: string; parts?: Record<string, Custom>; items: Item[] }

/** How large one is that does not say: as large as it is in the interface. */
export const SIZES: Record<Part | 'html', [number, number]> = {
  box: [120, 80], oval: [120, 80], path: [120, 80],
  card: [240, 94], button: [120, 32], tag: [88, 24], list: [240, 128], segments: [240, 32], switch: [220, 48], field: [240, 56],
  callout: [280, 54], stat: [160, 94], person: [220, 56], text: [200, 24], heading: [240, 32], frame: [360, 240], html: [360, 220],
  rect: [160, 72], rounded: [160, 72], terminal: [160, 56], ellipse: [160, 96], diamond: [160, 112], parallelogram: [176, 72],
  hexagon: [176, 80], cylinder: [144, 104], document: [160, 96], actor: [64, 112], note: [176, 176],
  checklist: [240, 136], table: [360, 160], class: [220, 120], code: [360, 160], formula: [280, 72], quote: [280, 88], qr: [144, 144], image: [320, 200],
  bars: [320, 200], trend: [320, 200], pie: [320, 200], chart: [440, 300], progress: [280, 72],
  steps: [480, 80], timeline: [280, 208], kanban: [240, 240], quadrant: [400, 320], funnel: [280, 200],
};
/** How far inside its box the middle of a side of one is, where a line takes hold: of a shape that leans. */
export const INSET: Partial<Record<Part, number>> = { parallelogram: 8 };
export const sizeOf = (kind: string, parts: Board['parts'] = {}): [number, number] => SIZES[kind as Part] ?? [parts[kind]?.w ?? 240, parts[kind]?.h ?? 80];
/** How many things, lines among them, a board holds. */
export const MOST = 2000;
/** Each of them is a page of its own inside the board's. */
const MOST_HTML = 50;
/** How far from its corner anything can be. */
export const FAR = 100_000;
/** How long the code of an html thing, and the words of any, can be. What is longer is no item: who writes must stop there. */
export const LONGEST = 200_000;
export const WORDS = 10_000;
/** And that of an outline. */
export const OUTLINE = 50_000;
const isOutline = (d: unknown): d is string => typeof d === 'string' && d.length <= OUTLINE && /^\s*[Mm][\d\s,.eE+\-MmLlHhVvCcSsQqTtAaZz]*$/u.test(d);
/** Drawn free: put on one another as whoever draws likes, and no larger for what is in it. */
export const isFree = (item: Item): boolean => (GROUPS.drawing as readonly string[]).includes(item.kind) || (item as Node).wrap === false || (item as Node).group !== undefined;

export class BoardError extends Error {}

const near = (value: unknown): value is number => typeof value === 'number' && Math.abs(value) <= FAR;
const plain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isEnd = (value: unknown): value is End => (typeof value === 'string' && value !== '') || (Array.isArray(value) && value.length === 2 && value.every(near));

/** One thing as it can be drawn, or what is wrong with it. Only what is known of it is taken. */
export function itemFrom(said: unknown, parts: Board['parts'] = {}): Item {
  if (!plain(said) || typeof said.id !== 'string' || !said.id || said.id.length > 80) throw new BoardError('Every item needs an "id", a short string');
  const { id, kind, text, tone, code } = said;
  const not = (what: string): never => { throw new BoardError(`Item "${id}": ${what}`); };
  // What every object has of itself, such as `constructor`, would be taken for that where ids are looked up,
  // and what cannot be seen marks where one key of the shared map ends (board-live.ts).
  if (id in {} || [...id].some((letter) => letter < ' ')) not('that id cannot be, take another');
  if (text !== undefined && (typeof text !== 'string' || text.length > WORDS)) not('"text" is a string');
  if (tone !== undefined && !(TONES as readonly unknown[]).includes(tone)) not(`"tone" is one of ${TONES.join(', ')}`);
  const words = { ...(text ? { text: text as string } : {}), ...(tone ? { tone: tone as Tone } : {}) };
  if (kind === 'line') {
    if (!isEnd(said.from) || !isEnd(said.to)) not('a line needs "from" and "to", each the id of an item or [x, y]');
    const side = (key: 'fromSide' | 'toSide') => {
      if (said[key] !== undefined && !(SIDES as readonly unknown[]).includes(said[key])) not(`"${key}" is one of ${SIDES.join(', ')}`);
      return said[key] ? { [key]: said[key] as Side } : {};
    };
    return { id, kind, from: said.from as End, to: said.to as End, ...side('fromSide'), ...side('toSide'), ...words, ...(said.head === false ? { head: false } : {}), ...(said.dashed === true ? { dashed: true } : {}), ...looksFrom(said, not, LINE_LOOKS) };
  }
  const known = [...PARTS, 'html', ...Object.keys(parts)];
  if (!known.includes(kind as string)) not(`"kind" is one of ${known.join(', ')}, line`);
  const [wide, high] = sizeOf(kind as string, parts);
  const { x, y, w = wide, h = high } = said;
  if (!near(x) || !near(y)) not('needs "x" and "y", numbers');
  if (!near(w) || !near(h) || w < 1 || h < 1) not('"w" and "h" are numbers above 0');
  if (kind === 'html' && (typeof code !== 'string' || !code.trim() || code.length > LONGEST)) not('an html item needs "code"');
  if (kind === 'path' && !isOutline(said.d)) not('a path needs "d", an outline as SVG writes it, beginning with M');
  if (said.view !== undefined && !(Array.isArray(said.view) && said.view.length === 2 && said.view.every((one) => near(one) && one > 0))) not('"view" is [w, h], the size "d" was drawn at');
  // Sized later, it is still known what `d` was drawn at.
  const outline = kind === 'path' ? { d: said.d as string, view: (said.view ?? [w, h]) as [number, number] } : {};
  return { id, kind: kind as string, x: x as number, y: y as number, w: w as number, h: h as number, ...words, ...outline, ...looksFrom(said, not), ...(kind === 'html' ? { code: code as string } : {}) };
}

/**
 * Which board each of a text's is, in the order they stand: what its code says,
 * and otherwise the name of its file, without the ending. Where a later one says
 * the id of another but is not the same, as a copy that was then changed, it is
 * a board of its own and goes by its file, with a number where that is taken. Each id holds one shared map, so two
 * boards never stand for one.
 *
 * `begun`: whether a map was begun for an id (board-live.ts). One that was begun
 * by its file is that board still, also once the one it made way for is gone.
 */
export function boardIds(boards: readonly { code: string; name: string }[], begun: (id: string) => boolean = () => false): string[] {
  const held = new Map<string, string>();
  const says = boards.map(({ code }) => boardFrom(code).id);
  return boards.map(({ code, name }, index) => {
    const file = name.replace(/\.\w+$/u, '');
    let id = says[index] === undefined || (!says.includes(file) && begun(file)) ? file : says[index]!;
    // Another may say the name of this file as its id.
    for (let at = 1; held.has(id) && held.get(id) !== code; at += 1) id = at === 1 ? file : `${file}-${at}`;
    held.set(id, code);
    return id;
  });
}

/** Whether a text is meant to be a board. */
export const isBoard = (code: string): boolean => /^\s*\{\s*"board"\s*:/u.test(code);

function parsed(code: string): { id?: string; items: unknown[]; parts: NonNullable<Board['parts']> } {
  let said: unknown;
  try { said = JSON.parse(code); } catch (error) { throw new BoardError(`The board is no JSON: ${(error as Error).message}`); }
  if (!plain(said) || said.board !== 1 || !Array.isArray(said.items) || (said.parts !== undefined && !plain(said.parts))) throw new BoardError('A board is {"board":1,"items":[…]}');
  const parts: NonNullable<Board['parts']> = {};
  for (const [name, one] of Object.entries((said.parts ?? {}) as Record<string, unknown>)) {
    if (!/^[a-z][a-z0-9-]{0,39}$/u.test(name) || name in {} || [...PARTS, 'html', 'line'].includes(name)) throw new BoardError(`A part of your own needs a new name in small letters, not "${name}"`);
    if (!plain(one) || typeof one.html !== 'string' || !one.html.trim() || one.html.length > 20_000) throw new BoardError(`Part "${name}" needs "html"`);
    const { html, w, h } = one as unknown as Custom;
    parts[name] = { html, ...(near(w) && w >= 1 ? { w } : {}), ...(near(h) && h >= 1 ? { h } : {}) };
  }
  const { id } = said;
  return { ...(typeof id === 'string' && /^[\w-]{1,64}$/u.test(id) ? { id } : {}), items: said.items, parts };
}

const htmlIn = (items: readonly Item[]) => items.filter((item) => item.kind === 'html').length;

/**
 * What is whole in a list: no id twice, and no line to what is not there.
 * `before`: what was on the board already. Where two put in more between them
 * than a board holds, it stays, and can be taken away again but not added to.
 */
function whole(items: Item[], parts: NonNullable<Board['parts']>, id?: string, before: readonly Item[] = []): Board {
  if (items.length > Math.max(MOST, before.length)) throw new BoardError(`A board holds ${MOST} items at most`);
  if (htmlIn(items) > Math.max(MOST_HTML, htmlIn(before))) throw new BoardError(`A board holds ${MOST_HTML} html items at most`);
  const ids = new Set<string>();
  for (const { id } of items) {
    if (ids.has(id)) throw new BoardError(`Two items have the id "${id}"`);
    ids.add(id);
  }
  const nodes = new Set(items.filter((item) => item.kind !== 'line').map((item) => item.id));
  // A line goes with what it joined: taking a box away takes its lines.
  const kept = items.filter((item) => item.kind !== 'line' || [(item as Line).from, (item as Line).to].every((end) => typeof end !== 'string' || nodes.has(end)));
  return { board: 1, ...(id ? { id } : {}), ...(Object.keys(parts).length ? { parts } : {}), items: kept };
}

export function boardFrom(code: string): Board {
  const { id, items, parts } = parsed(code);
  return whole(items.map((item) => itemFrom(item, parts)), parts, id);
}
/**
 * The code of a board. No `<` stands in it, so that no browser takes a part of
 * it for a tag. The parts stand by name: two who were told of them in another
 * order must say the same board with the same code.
 */
export const boardCode = ({ id, parts, items }: Board): string => {
  const named = Object.entries(parts ?? {}).toSorted(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify({ board: 1, ...(id ? { id } : {}), ...(named.length ? { parts: Object.fromEntries(named) } : {}), items }).replace(/</gu, '\\u003c');
};

/**
 * What was said on top of a board that is there. An item with a known id is
 * changed in what is said of it and keeps the rest, a new one is added, and
 * `"gone": true` takes one away. What is not named stays as it was. `null`
 * takes back what was said of a field before.
 */
export function patchBoard(before: Board, code: string): Board {
  const said = parsed(code);
  const parts = { ...before.parts, ...said.parts };
  const items = new Map<string, Item>(before.items.map((item) => [item.id, item]));
  for (const item of said.items) {
    if (!plain(item) || typeof item.id !== 'string') throw new BoardError('Every item needs an "id", a short string');
    if (item.gone === true) items.delete(item.id);
    else items.set(item.id, itemFrom(Object.fromEntries(Object.entries({ ...items.get(item.id), ...item }).filter(([, value]) => value !== null)), parts));
  }
  return whole([...items.values()], parts, before.id ?? said.id, before.items);
}

/** Said the same, in whatever order it was said. */
const inOrder = (value: unknown) => JSON.stringify(value, (_key, part: unknown) => (plain(part) ? Object.fromEntries(Object.entries(part).toSorted(([a], [b]) => (a < b ? -1 : 1))) : part));
const same = (a: unknown, b: unknown) => a === b || inOrder(a) === inOrder(b);

/** The words in pieces that one thing each can hold, broken between lines where they can be. */
function pieces(text: string): string[] {
  const all: string[] = [];
  let rest = text;
  while (rest.length > WORDS) {
    const line = rest.lastIndexOf('\n', WORDS);
    let at = line > 0 ? line : WORDS;
    // Not between the two halves of one sign.
    if (line <= 0 && /[\uD800-\uDBFF]/u.test(rest[at - 1]!)) at -= 1;
    all.push(rest.slice(0, at));
    rest = rest.slice(line > 0 ? at + 1 : at);
  }
  return [...all, rest];
}

/**
 * One item that two changed, field by field: what I changed of it is mine, and the rest is as they have it.
 * `over`: words of both that it cannot hold.
 */
function joined(was: Item, mine: Item, theirs: Item, parts: Board['parts']): { item: Item; over: string[] } {
  const out = { ...theirs } as unknown as Record<string, unknown>;
  const [before, now] = [was, mine] as unknown as Record<string, unknown>[];
  for (const key of new Set([...Object.keys(before!), ...Object.keys(now!)])) {
    if (same(before![key], now![key])) continue;
    // Words that both wrote are brought together: neither's are dropped.
    if (key === 'text') out[key] = mergeKept(String(before![key] ?? ''), String(now![key] ?? ''), String(out[key] ?? '')).text || undefined;
    else if (now![key] === undefined) delete out[key];
    else out[key] = now![key];
  }
  const [text = '', ...over] = pieces(String(out.text ?? ''));
  if (over.length) out.text = text;
  // Code that one wrote while the other made another kind of thing of it would go without a word: it stays what it is written on.
  const coded = [mine, theirs].find((one): one is Node & { code: string } => one.kind === 'html' && !same((one as Node).code, before!.code));
  if (coded && out.kind !== 'html') Object.assign(out, { kind: 'html', code: coded.code });
  // Both together can be nothing, as when one made a line of what the other sized.
  try { return { item: itemFrom(out, parts), over }; } catch { return { item: mine, over: [] }; }
}

/** What goes on from an item that is full, as another of its kind just below it, or a second line beside a line. */
function goesOn(from: Item, over: string[], taken: Set<string>): Item[] {
  let count = 1;
  return over.map((text, index) => {
    let id = from.id;
    while (taken.has(id)) id = `${from.id.slice(0, 70)}-${count += 1}`;
    taken.add(id);
    return from.kind === 'line' ? { ...from, id, text } : { ...(from as Node), id, text, y: Math.min(FAR, (from as Node).y + (index + 1) * ((from as Node).h + 24)) };
  });
}

/** Of the ids both orders have, those that stand elsewhere than they did: all but the longest run still in order. */
function movedIn(was: Item[], now: Item[]): Set<string> {
  const at = new Map(was.map((item, index) => [item.id, index]));
  const seen = now.filter((item) => at.has(item.id)).map((item) => ({ id: item.id, at: at.get(item.id)! }));
  const ends: number[] = [];
  const from: number[] = [];
  seen.forEach((one, index) => {
    let [low, high] = [0, ends.length];
    while (low < high) { const middle = (low + high) >> 1; if (seen[ends[middle]!]!.at < one.at) low = middle + 1; else high = middle; }
    from[index] = low ? ends[low - 1]! : -1;
    ends[low] = index;
  });
  const moved = new Set(seen.map((one) => one.id));
  for (let index = ends.at(-1) ?? -1; index >= 0; index = from[index]!) moved.delete(seen[index]!.id);
  return moved;
}

type Spot = [number, number];
/** The words of a line whose end is gone, by themselves where the line was. `nodes`: what its ends were, wherever that is still known. */
export function adrift({ id, from, to, text, tone }: Line, nodes: ReadonlyMap<string, Item>): Item {
  const at = (end: End): Spot | null => {
    if (typeof end !== 'string') return end;
    const node = nodes.get(end) as Node | undefined;
    return node && node.kind !== 'line' ? [node.x + node.w / 2, node.y + node.h / 2] : null;
  };
  const [a, b] = [at(from), at(to)];
  const [x, y] = a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a ?? b ?? [0, 0];
  const [w, h] = SIZES.text;
  const within = (value: number) => Math.round(Math.max(-FAR, Math.min(FAR, value)));
  return { id, kind: 'text', x: within(x - w / 2), y: within(y - h / 2), w, h, text: text!, ...(tone ? { tone } : {}) };
}

/** Two changed one board. What I changed is mine, down to the field, and all else is as they have it. */
export function mergeBoards(base: Board, mine: Board, theirs: Board): Board {
  const was = new Map(base.items.map((item) => [item.id, item]));
  const my = new Map(mine.items.map((item) => [item.id, item]));
  const their = new Map(theirs.items.map((item) => [item.id, item]));
  const parts: NonNullable<Board['parts']> = {};
  for (const name of new Set([...Object.keys(mine.parts ?? {}), ...Object.keys(theirs.parts ?? {})])) {
    const part = same(base.parts?.[name], mine.parts?.[name]) ? theirs.parts?.[name] : mine.parts?.[name];
    if (part) parts[name] = part;
  }
  // Every definition there was, for the items: one may have taken away what the other put an item of in.
  const known = { ...base.parts, ...theirs.parts, ...mine.parts, ...parts };
  const out: Item[] = [];
  const taken = new Set([...was.keys(), ...my.keys(), ...their.keys()]);
  /** What went on from what was full. */
  const further: Item[] = [];
  for (const item of theirs.items) {
    const [before, now] = [was.get(item.id), my.get(item.id)];
    if (!now) { if (!before) out.push(item); } else if (!before) out.push(now); else {
      const both = joined(before, now, item, known);
      const more = goesOn(both.item, both.over, taken);
      further.push(...more);
      out.push(both.item, ...more);
    }
  }
  // What only I have: what I put in, and what I changed that they took away, with the lines that hold on to it.
  const kept = new Set<string>();
  for (const item of mine.items) if (!their.has(item.id) && !same(was.get(item.id), item)) kept.add(item.id);
  for (const item of mine.items) {
    const line = item as Line;
    if (!their.has(item.id) && item.kind === 'line' && [line.from, line.to].some((end) => typeof end === 'string' && kept.has(end) && was.has(end))) kept.add(item.id);
  }
  out.push(...mine.items.filter((item) => kept.has(item.id)));
  // And where I put one over or under others, it stays there.
  const moved = movedIn(base.items, mine.items);
  for (const [index, item] of mine.items.entries()) {
    const at = out.findIndex((one) => one.id === item.id);
    if (!moved.has(item.id) || at < 0) continue;
    const [taken] = out.splice(at, 1);
    const under = mine.items.slice(0, index).findLast((one) => out.some((other) => other.id === one.id));
    out.splice(under ? out.findIndex((one) => one.id === under.id) + 1 : 0, 0, taken!);
  }
  // A line goes with its end, and not the words that either wrote on it: those stay by themselves.
  const nodes = new Set(out.filter((item) => item.kind !== 'line').map((item) => item.id));
  const ever = new Map([...base.items, ...theirs.items, ...mine.items, ...out].map((item) => [item.id, item]));
  for (const line of [...mine.items, ...theirs.items, ...further]) {
    if (line.kind !== 'line' || !line.text || line.text === was.get(line.id)?.text) continue;
    const at = out.findIndex((one) => one.id === line.id);
    const now = (at < 0 ? line : out[at]!) as Line;
    if (now.kind !== 'line' || [now.from, now.to].every((end) => typeof end !== 'string' || nodes.has(end))) continue;
    const alone = adrift(now, ever) as Node;
    // Not all on one spot.
    out.splice(at < 0 ? out.length : at, at < 0 ? 0 : 1, { ...alone, y: Math.min(FAR, alone.y + (further.indexOf(line) + 1) * (alone.h + 24)) });
  }
  // A definition stays as long as something is of it.
  for (const { kind } of out) if (Object.hasOwn(known, kind)) parts[kind] = known[kind]!;
  // Each held no more than a board does: what both put in can be more, and none of it is dropped.
  return whole(out, parts, base.id ?? theirs.id ?? mine.id, out);
}

/** About how many lines of `wide` points the words come to: nothing here can measure them. */
function rows(text: string, wide: number): number {
  const room = Math.max(1, wide / 8);
  // Han and kana are twice as wide as the letters of a line.
  return text.split('\n').reduce((all, line) => all + Math.max(1, Math.ceil([...line].reduce((sum, letter) => sum + (letter > '\u2e7f' ? 2 : 1), 0) / room)), 0);
}
/** About how tall a thing is drawn: one that shows its words line by line grows with them (board-draw.ts). */
function tall({ kind, w, h, text = '' }: Node): number {
  if (kind === 'kanban') return Math.max(h, 44 + text.split('\n').slice(1).filter((line) => line.trim()).reduce((all, card) => all + 22 + 20 * rows(card, w - 40), 0));
  if (kind === 'table' || kind === 'list' || kind === 'checklist' || kind === 'timeline') return Math.max(h, 16 + 30 * rows(text, w - 40));
  if (kind === 'note' || kind === 'card' || kind === 'text' || kind === 'rect' || kind === 'rounded') return Math.max(h, 4 + 20 * rows(text, w - 24));
  return h;
}

/** What a change made lie over something else that it did not lie over before, in words for whoever made it. */
export function covered(was: Board, now: Board): string[] {
  const boxes = ({ items }: Board) => new Map(items.filter((item): item is Node => item.kind !== 'line' && item.kind !== 'frame' && !isFree(item)).map((item) => [item.id, { x: item.x, y: item.y, right: item.x + item.w, foot: item.y + tall(item) }]));
  const [before, after] = [boxes(was), boxes(now)];
  type Box = { x: number; y: number; right: number; foot: number };
  const meet = (a?: Box, b?: Box) => Boolean(a && b && a.x < b.right && b.x < a.right && a.y < b.foot && b.y < a.foot);
  const found: string[] = [];
  const all = [...after];
  const changed = new Set(all.filter(([id, box]) => JSON.stringify(before.get(id)) !== JSON.stringify(box)).map(([id]) => id));
  for (const [index, [id, box]] of all.entries()) {
    for (const [other, under] of all.slice(index + 1)) {
      if ((changed.has(id) || changed.has(other)) && meet(box, under) && !meet(before.get(id), before.get(other))) found.push(`"${id}" (down to y ${box.foot}) and "${other}" (down to y ${under.foot}) now overlap`);
      if (found.length === 8) return found;
    }
  }
  return found;
}

// --- Where things go ------------------------------------------------------------------------------

export interface Area { x: number; y: number; w: number; h: number }
/** Left free between what is put down and what is there, and how near it may come once it is snapped to the grid. */
const [APART, CLEAR] = [24, 12];

/**
 * Where a thing of this size finds room, as near to `middle` as there is any:
 * its upper left corner. `taken`: what is there. `seen`: what can be seen, where
 * it goes if it fits anywhere there.
 */
export function freeSpot(taken: Area[], w: number, h: number, middle: { x: number; y: number }, seen?: Area): { x: number; y: number } {
  const snap = (value: number) => Math.round(value / 10) * 10;
  const want = { x: middle.x - w / 2, y: middle.y - h / 2 };
  const free = (x: number, y: number) => taken.every((one) => x >= one.x + one.w + CLEAR || one.x >= x + w + CLEAR || y >= one.y + one.h + CLEAR || one.y >= y + h + CLEAR);
  if (free(snap(want.x), snap(want.y))) return { x: snap(want.x), y: snap(want.y) };
  // Beside the things that are nearest, or in line with them.
  const away = (one: Area) => Math.hypot(one.x + one.w / 2 - middle.x, one.y + one.h / 2 - middle.y);
  const near = taken.toSorted((a, b) => away(a) - away(b)).slice(0, 40);
  const xs = new Set([want.x, ...near.flatMap((one) => [one.x + one.w + APART, one.x - APART - w, one.x + (one.w - w) / 2])].map(snap));
  const ys = new Set([want.y, ...near.flatMap((one) => [one.y + one.h + APART, one.y - APART - h, one.y + (one.h - h) / 2])].map(snap));
  // Past all of them there is always room.
  xs.add(snap(Math.max(...taken.map((one) => one.x + one.w)) + APART));
  const inSight = (x: number, y: number) => !seen || (x >= seen.x && y >= seen.y && x + w <= seen.x + seen.w && y + h <= seen.y + seen.h);
  const spots = [...xs].flatMap((x) => [...ys].map((y) => ({ x, y, far: (x - want.x) ** 2 + (y - want.y) ** 2, out: inSight(x, y) ? 0 : 1 })));
  const found = spots.toSorted((a, b) => a.out - b.out || a.far - b.far).find(({ x, y }) => free(x, y))!;
  return { x: found.x, y: found.y };
}

export type Align = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom' | 'across' | 'down';

/** Where each of these comes to stand, lined up or with as much room between one and the next. */
export function aligned(boxes: Area[], how: Align): { x: number; y: number }[] {
  const at = boxes.map(({ x, y }) => ({ x, y }));
  const [axis, size] = ['left', 'centre', 'right', 'across'].includes(how) ? ['x', 'w'] as const : ['y', 'h'] as const;
  const low = Math.min(...boxes.map((box) => box[axis]));
  const high = Math.max(...boxes.map((box) => box[axis] + box[size]));
  if (how === 'across' || how === 'down') {
    const order = boxes.map((_, index) => index).toSorted((a, b) => boxes[a]![axis] + boxes[a]![size] / 2 - boxes[b]![axis] - boxes[b]![size] / 2);
    const room = (high - low - boxes.reduce((sum, box) => sum + box[size], 0)) / Math.max(1, boxes.length - 1);
    let next = low;
    for (const index of order) { at[index]![axis] = Math.round(next); next += boxes[index]![size] + room; }
    return at;
  }
  const share = how === 'left' || how === 'top' ? 0 : how === 'right' || how === 'bottom' ? 1 : 0.5;
  for (const [index, box] of boxes.entries()) at[index]![axis] = Math.round(low + (high - low - box[size]) * share);
  return at;
}
