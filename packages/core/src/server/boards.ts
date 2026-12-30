// A board that stands in a post, for whoever reads or changes it from here while
// people may be on it. What they are doing is in the board's live map, in the
// same document as the text: a change goes into that map field by field, so what
// is not named stays theirs, and it reaches every open canvas as one update
// together with the new picture in the text. Words are written on top of what
// the agent last had before it, so that it drops none that it has not seen: of
// an item it was never shown, it neither rewrites nor takes away the words.

import * as Y from 'yjs';

import { mergeText } from '../../../merge/src/words.ts';
import { changeIn } from '../../../merge/src/yjs.ts';
import { type End, boardCode, BoardError, boardFrom, boardIds, covered, isBoard, patchBoard, sizeOf, type Board, type Item, type Line } from '../../../widgets/src/board.ts';
import { begunIn, joinLive, liveName, readLive, signLive, tookLive, writeLive } from '../../../widgets/src/board-live.ts';
import { WidgetError } from '../../../widgets/src/notes.ts';
import { widgetName } from '../shared/text/widgets.ts';
import { placed, spelled } from './board-place.ts';
import { Mistake, missing } from './mistake.ts';
import { sumOf } from './seen.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';
import type { Widgets } from './widgets.ts';

export interface Boards { store: Store; texts: Texts; widgets: Widgets }

/** What people write on the things of a board, by the thing. */
export type Words = Record<string, { text?: string; code?: string }>;
/** The same as it is remembered: of a board with too many words to keep, only a sum of each. */
export type Known = Record<string, { text?: string | { sum: string }; code?: string | { sum: string } }>;
/** What one agent last had before it of the words on a board. */
export interface Reader {
  /**
   * Of each board of a text, as it is this moment: what the agent learns later is
   * not in it. `file`: the picture that stands there, whose code it may have written itself.
   */
  knows: (body: string) => (board: string, file: string) => Known | null;
  saw: (body: string, board: string, words: Known) => void;
}
const WRITTEN = ['text', 'code'] as const;
export const wordsOf = (board: Board): Words => Object.fromEntries(board.items.map((item) => [item.id, { text: item.text ?? '', ...('code' in item && item.code ? { code: item.code } : {}) }]));

/** One board of a text, and each place it stands in. */
interface Standing { id: string; code: string; title: string; places: Y.XmlElement[] }

const widgetsIn = (of: Y.XmlFragment): Y.XmlElement[] => of.toArray().flatMap((child) => (child instanceof Y.XmlElement ? (child.nodeName === 'widget' ? [child] : widgetsIn(child)) : []));
const nameOf = (node: Y.XmlElement): string => widgetName(String(node.getAttribute('src'))) ?? '';

/** Code by the name of its file, empty where there is none. What is kept under a name never changes. */
type Codes = Map<string, string>;
async function fetched(widgets: Widgets, codes: Codes, names: string[]): Promise<boolean> {
  const unknown = names.filter((name) => name && !codes.has(name));
  for (const name of unknown) codes.set(name, await widgets.code(name) ?? '');
  return unknown.length > 0;
}

function standing(doc: Y.Doc, fragment: Y.XmlFragment, codes: Codes): Standing[] {
  const boards = widgetsIn(fragment).flatMap((node) => {
    const name = nameOf(node);
    const code = codes.get(name) ?? '';
    if (!isBoard(code)) return [];
    try { boardFrom(code); } catch { return []; }
    return [{ node, name, code }];
  });
  const found = new Map<string, Standing>();
  for (const [index, id] of boardIds(boards, begunIn(doc)).entries()) {
    const { node, code } = boards[index]!;
    const one = found.get(id) ?? { id, code, title: String(node.getAttribute('title') ?? ''), places: [] };
    one.places.push(node);
    found.set(id, one);
  }
  return [...found.values()];
}

/** The one that is meant: by its id or an address it has or had, or the only one there is. */
function pick(all: Standing[], which: string, codes: Codes): Standing {
  const some = () => (all.length ? `The boards here: ${all.map(({ id, title }) => `${id}${title ? ` ("${title}")` : ''}`).join(', ')}.` : 'There is no board in this text. A board is put in with attach and write.');
  if (!which) {
    if (all.length === 1) return all[0]!;
    if (!all.length) throw missing(some());
    throw new Mistake(`Say which board by its id. ${some()}`);
  }
  const name = widgetName(which);
  const was = name && isBoard(codes.get(name) ?? '') ? boardIds([{ code: codes.get(name)!, name }])[0] : null;
  // The one at that address first: another may say the same id.
  const one = all.find(({ places }) => places.some((node) => nameOf(node) === name)) ?? all.find(({ id }) => id === which) ?? all.find(({ id }) => id === was);
  if (!one) throw missing(`There is no board "${which}" here. ${some()}`);
  return one;
}

/** The map of a board, brought together with the code in the text. A map nobody began on is told which board it is of. */
function joined(map: Y.Map<unknown>, { code, id }: Standing): Board {
  return { ...joinLive(map, boardCode({ ...boardFrom(code), id })), id };
}

/**
 * A thing named twice in one change is named once, with all that was said of it
 * in its order: what is asked before anything is written has to see what is
 * written. One that is taken away and put again is named for both.
 */
function together(said: unknown): unknown {
  const items = (said as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return said;
  type Said = { id?: unknown; gone?: unknown } | null;
  const all: Said[] = [];
  /** Where each was named last. */
  const at = new Map<unknown, number>();
  for (const one of items as Said[]) {
    const before = typeof one?.id === 'string' ? at.get(one.id) : undefined;
    const had = before === undefined ? undefined : all[before];
    if (had && had.gone !== true && one!.gone !== true) all[before!] = { ...had, ...one };
    else { all.push(one); if (one) at.set(one.id, all.length - 1); }
  }
  return { ...(said as object), items: all };
}

/** What a change says, as `patchBoard` takes it, or what is wrong with it. */
function patched(before: Board, said: unknown): Board {
  const not = (): never => { throw new BoardError('board is {"items":[…]}, with only what is to be other than it is'); };
  if (typeof said !== 'object' || said === null || Array.isArray(said)) not();
  const { items = [], parts } = said as { items?: unknown; parts?: unknown };
  if (!Array.isArray(items) || (!items.length && !parts)) not();
  const named = items as unknown[] as { id?: unknown; kind?: unknown; gone?: unknown }[];
  const there = new Set(before.items.map((item) => item.id));
  const stays = named.filter((item) => typeof item?.id === 'string' && item.gone !== true) as { id: string; kind?: unknown }[];
  for (const { id, kind } of stays) if (!there.has(id) && kind === undefined) throw new BoardError(`There is no item "${id}" on the board now. Read it again. A new one needs "kind"`);
  const next = patchBoard(before, JSON.stringify({ board: 1, parts, items }));
  const kept = new Set(next.items.map((item) => item.id));
  // A line to what is not there is left out of a board. Whoever names it is told.
  for (const { id } of stays) if (!kept.has(id)) throw new BoardError(`Line "${id}": its "from" or "to" is no item on the board`);
  return next;
}

/**
 * A change as it goes on top of the board that is there now, where others may
 * have written since the agent read it: both are kept, and where both rewrote the
 * same words nothing is written. `told`: what stands there now and is other than
 * what the agent said, for it to hear. `clashed`: what stood in the way.
 */
function against(knew: Known, now: Board, said: unknown): { said: unknown; told: Words; clashed: Words } {
  const [told, clashed]: [Words, Words] = [{}, {}];
  const items = (said as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return { said, told, clashed };
  const there = new Map(now.items.map((item) => [item.id, item as Item & { code?: string }]));
  /** What it was shown of a field, where it was. */
  const shown = (id: string, field: (typeof WRITTEN)[number]) => (Object.hasOwn(knew, id) ? knew[id]![field] : undefined);
  /** Whether it has not been shown what stands there now, so that it may not know what it would drop. */
  const unseen = (id: string, field: (typeof WRITTEN)[number], theirs: string) => {
    const was = shown(id, field);
    if (was === undefined) return theirs !== '';
    return typeof was === 'string' ? was !== theirs : was.sum !== sumOf(theirs).sum;
  };
  const next = items.map((one: unknown) => {
    const { id } = (one ?? {}) as { id?: unknown };
    const current = typeof id === 'string' ? there.get(id) : undefined;
    if (!current) return one;
    const item = { ...(one as Record<string, unknown>) };
    for (const field of WRITTEN) {
      const theirs = current[field] ?? '';
      if (!unseen(current.id, field, theirs)) continue;
      // Taken away, or made a thing that has no code, it would take along what the agent never saw.
      if (item.gone === true || (field === 'code' && item.kind !== undefined && item.kind !== 'html')) { (clashed[current.id] ??= {})[field] = theirs; continue; }
      const mine = item[field] === null ? '' : item[field];
      if (typeof mine !== 'string' || mine === theirs) continue;
      const was = shown(current.id, field);
      const merged = typeof was === 'string' ? mergeText(was, mine, theirs, { lines: true }) : null;
      if (merged === null) (clashed[current.id] ??= {})[field] = theirs;
      else if (merged !== mine) {
        item[field] = merged || null;
        (told[current.id] ??= {})[field] = merged;
      }
    }
    return item;
  });
  // A line goes with what it joined, and what is written on it goes along.
  const named = new Map((next as { id?: unknown }[]).map((item) => [item?.id, item as { gone?: unknown; kind?: unknown; from?: unknown; to?: unknown }]));
  for (const line of now.items) {
    const after = named.get(line.id);
    // Only what is still a line once all of it is done: one made into something else keeps its words.
    if (line.kind !== 'line' || after?.gone === true || (after?.kind ?? 'line') !== 'line') continue;
    const { from = (line as Line).from, to = (line as Line).to } = after ?? {};
    const theirs = line.text ?? '';
    // Taken away, or made a line itself, it is nothing a line can hold on to.
    const goes = (end: End) => typeof end === 'string' && (named.get(end)?.gone === true || named.get(end)?.kind === 'line');
    if ([from, to].some((end) => goes(end as End)) && unseen(line.id, 'text', theirs)) (clashed[line.id] ??= {}).text = theirs;
  }
  return { said: { ...(said as object), items: next }, told, clashed };
}

/** What the agent has before it now: what it knew, and what it has just said or been told. */
function learned(knew: Known | null, said: unknown): Known {
  const all: Known = { ...knew };
  for (const item of ((said as { items?: unknown }).items ?? []) as Record<string, unknown>[]) {
    const id = item.id as string;
    if (item.gone === true) { delete all[id]; continue; }
    for (const field of WRITTEN) if (field in item) all[id] = { ...all[id], [field]: (item[field] ?? '') as string };
  }
  return all;
}

const sayClash = (clashed: Words): string => `You have not read what stands where you would write, or somebody else has written there since. Nothing was written. It now says: ${JSON.stringify(clashed)}. Send your change again with theirs in it`;

/** As short as it can be said: without the sizes that every one of a kind has. */
const short = (board: Board): string => boardCode({
  ...board,
  items: board.items.map((item) => {
    if (item.kind === 'line') return item;
    const { w, h, ...rest } = item as Item & { w: number; h: number };
    const [wide, high] = sizeOf(item.kind, board.parts);
    return { ...rest, ...(w === wide ? {} : { w }), ...(h === high ? {} : { h }) } as Item;
  }),
});

/** Says in plain words what a board or its code is refused for. */
function plainly(error: unknown): never {
  if (error instanceof BoardError || error instanceof SyntaxError) throw new Mistake(`${error.message}.`);
  if (error instanceof WidgetError) throw new Mistake(`${error.line ? `Line ${error.line}: ` : ''}${error.message}.`);
  throw error;
}

/** Agents that change boards of one text take turns, so that none takes a picture without what another just did. */
const turns = new Map<string, Promise<unknown>>();
async function inTurn<Value>(body: string, work: () => Promise<Value>): Promise<Value> {
  const before = turns.get(body);
  const mine = (async () => { await before?.catch(() => {}); return work(); })();
  turns.set(body, mine);
  try { return await mine; } finally { if (turns.get(body) === mine) turns.delete(body); }
}

/** The board as it is this moment: what people have on their canvas, or else the code in the text. */
export const readBoard = (boards: Boards, body: string, which: string, reader?: Reader, still?: () => void): Promise<string> =>
  // Where it counts as seen, only after the changes sent before it, so that it shows what they did.
  (reader ? inTurn(body, () => read(boards, body, which, reader, still)) : read(boards, body, which, undefined, still));

/** `still`: asked once more after the last wait, and throws where it may no longer be read. */
async function read({ store, texts, widgets }: Boards, body: string, which: string, reader?: Reader, still?: () => void): Promise<string> {
  const codes: Codes = new Map();
  await fetched(widgets, codes, [widgetName(which) ?? '']);
  for (;;) {
    // A copy, so nothing that is done to it here is kept.
    const doc = store.doc(body);
    if (await fetched(widgets, codes, widgetsIn(texts.fragment(doc)).map(nameOf))) continue;
    still?.();
    try {
      const board = pick(standing(doc, texts.fragment(doc), codes), which, codes);
      const map = doc.getMap(liveName(board.id));
      const read = readLive(map) ? doc.transact(() => joined(map, board)) : { ...boardFrom(board.code), id: board.id };
      reader?.saw(body, board.id, wordsOf(read));
      return short(read);
    } catch (error) {
      return plainly(error);
    }
  }
}

/** How often a picture is taken again, where people change the board while it is taken. */
const AGAIN = 3;

/**
 * What came of a change. `own`: the change itself and the text just before it,
 * for whoever may take it back. `now`: words that stand there otherwise than
 * said, with what others wrote. `covers`: what has come to lie over what.
 */
export interface Changed { id: string; src: string; now?: Words; covers?: string[]; notes?: string[]; own?: { before: Uint8Array; update: Uint8Array; was: string[] } }

/**
 * Changes a board in a text, naming only what changes, and writes nothing where
 * that is how it already is. `still`: asked once more after the last wait, and
 * throws where the change may no longer be made. `had`: what the agent knew when
 * it sent this. It has not heard of what it asked for before and still waits for.
 */
export const changeBoard = (boards: Boards, body: string, which: string, said: unknown, by: string, still?: () => void, reader?: Reader, had = reader?.knows(body)): Promise<Changed> => inTurn(body, () => change(boards, body, which, said, by, still, reader, had));

/**
 * Takes the pictures anew of the boards of a text whose picture does not say
 * what their maps do, as after something was taken back.
 */
export async function refreshBoards(boards: Boards, body: string, by: string): Promise<void> {
  if (!boards.widgets.able) return;
  for (const name of [...boards.store.doc(body).share.keys()]) {
    if (!name.startsWith(liveName(''))) continue;
    try {
      await inTurn(body, () => change(boards, body, name.slice(liveName('').length), null, by));
    } catch (error) {
      // Taken out of the text, or no picture can be made of it now: the next change to it takes one.
      if (!(error instanceof Mistake)) throw error;
    }
  }
}

/** Which things are other than they were, or are there or gone now. */
function changedOf(was: Board, now: Board): string[] {
  const said = (board: Board) => new Map(board.items.map((item) => [item.id, JSON.stringify(item)]));
  const [before, after] = [said(was), said(now)];
  return [...new Set([...before.keys(), ...after.keys()])].filter((id) => before.get(id) !== after.get(id));
}

/** `said` null: nothing is changed, only the picture brought up to the map. */
async function change({ store, texts, widgets }: Boards, body: string, which: string, said: unknown, by: string, still?: () => void, reader?: Reader, had?: ReturnType<Reader['knows']>): Promise<Changed> {
  const codes: Codes = new Map();
  await fetched(widgets, codes, [widgetName(which) ?? '']);
  let picture = { code: '', src: '' };
  try {
    for (let taken = 0; ;) {
      const { state } = store.body(body);
      const doc = store.docFrom(state);
      if (await fetched(widgets, codes, widgetsIn(texts.fragment(doc)).map(nameOf))) continue;
      // After every wait, as what comes next is gone through anew then. Also where nothing is written: what it is told says how the board stands.
      still?.();
      const board = pick(standing(doc, texts.fragment(doc), codes), which, codes);
      const map = doc.getMap(liveName(board.id));
      const file = nameOf(board.places[0]!);
      const knew = said === null ? null : had?.(board.id, file) ?? null;
      // Changes it sent before this one may have told it more by now: that is added to, never written on.
      const latest = () => reader?.knows(body)(board.id, file) ?? null;
      const work = () => {
        const live = joined(map, board);
        if (said === null) return [live, live, null, []] as const;
        const drawn = spelled(said, live);
        const meant = against(knew ?? {}, live, together(drawn.said));
        if (Object.keys(meant.clashed).length) {
          // It has been told how that stands, and its next change is made on it.
          const all = { ...latest() };
          for (const [id, words] of Object.entries(meant.clashed)) all[id] = { ...all[id], ...words };
          reader!.saw(body, board.id, all);
          throw new BoardError(sayClash(meant.clashed));
        }
        // Last, so that it is placed on the board as it is this moment.
        const done = placed(meant.said, live, drawn.chart);
        // Asked to arrange what is arranged already, nothing is left to change.
        const still = (meant.said as { arrange?: unknown }).arrange === true && !(done.said as { items: unknown[] }).items.length;
        return [live, still ? live : { ...patched(live, done.said), id: board.id }, meant, [...drawn.notes ?? [], ...done.notes]] as const;
      };
      // What is done to it here is what is written: see `changeIn` for why nothing else.
      let worked!: ReturnType<typeof work>;
      const begun = changeIn(doc, () => { worked = doc.transact(work); });
      const [was, next, meant, notes] = worked;
      /** What the agent is told beside the change, and what it has read with that. */
      const heard = (): Pick<Changed, 'now' | 'notes'> => {
        if (!meant) return {};
        reader?.saw(body, board.id, learned(latest(), meant.said));
        return { ...(Object.keys(meant.told).length ? { now: meant.told } : {}), ...(notes.length ? { notes: [...notes] } : {}) };
      };
      if (boardCode(next) === (said === null ? boardCode({ ...boardFrom(board.code), id: board.id }) : boardCode(was))) return { id: board.id, src: String(board.places[0]!.getAttribute('src')), ...heard() };
      const code = boardCode(next);
      if (picture.code !== code && taken < AGAIN) {
        picture = { code, src: (await widgets.make(code, board.title)).src };
        taken += 1;
        // What others did while it was made is in the text by now: look again.
        continue;
      }
      const old = board.places.map((node) => String(node.getAttribute('src')));
      // From here on nothing waits, so nobody comes between. Beginning the map is apart from
      // the change itself: taking that back leaves the board begun, with all that people did.
      const before = Y.encodeStateAsUpdate(doc);
      const made = changeIn(doc, () => doc.transact(() => {
        writeLive(map, next);
        // Whoever has it open sees who changed what.
        if (said !== null) signLive(map, by, changedOf(was, next));
        // Where people go on faster than a picture is taken, it is a little behind the map, which the next one mends.
        tookLive(map, picture.code);
        for (const node of board.places) node.setAttribute('src', picture.src);
      }))!;
      const update = begun ? Y.mergeUpdates([begun, made]) : made;
      store.room(state.length + update.length);
      if (store.write(body, update, by) === null) throw missing('That post is gone.');
      const covers = said === null ? [] : covered(was, next);
      return { id: board.id, src: picture.src, ...heard(), ...(covers.length ? { covers } : {}), own: { before, update: made, was: old } };
    }
  } catch (error) {
    return plainly(error);
  }
}
