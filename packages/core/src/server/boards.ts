// A board that stands in a post, for whoever reads or changes it from here while
// people may be on it. What they are doing is in the board's live map, in the
// same document as the text: a change goes into that map field by field, so what
// is not named stays theirs, and it reaches every open canvas as one update
// together with the new picture in the text.

import * as Y from 'yjs';

import { boardCode, BoardError, boardFrom, boardIds, isBoard, patchBoard, sizeOf, type Board, type Item } from '../../../widgets/src/board.ts';
import { joinLive, liveName, readLive, tookLive, writeLive } from '../../../widgets/src/board-live.ts';
import { WidgetError } from '../../../widgets/src/notes.ts';
import { widgetName } from '../shared/text/widgets.ts';
import { Mistake, missing } from './mistake.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';
import type { Widgets } from './widgets.ts';

export interface Boards { store: Store; texts: Texts; widgets: Widgets }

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

function standing(fragment: Y.XmlFragment, codes: Codes): Standing[] {
  const boards = widgetsIn(fragment).flatMap((node) => {
    const name = nameOf(node);
    const code = codes.get(name) ?? '';
    if (!isBoard(code)) return [];
    try { boardFrom(code); } catch { return []; }
    return [{ node, name, code }];
  });
  const found = new Map<string, Standing>();
  for (const [index, id] of boardIds(boards).entries()) {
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

/** What a change says, as `patchBoard` takes it, or what is wrong with it. */
function patched(before: Board, said: unknown): Board {
  const not = (): never => { throw new BoardError('board is {"items":[…]}, with only what is to be other than it is'); };
  if (typeof said !== 'object' || said === null || Array.isArray(said)) not();
  const { items = [], parts } = said as { items?: unknown; parts?: unknown };
  if (!Array.isArray(items) || (!items.length && !parts)) not();
  const named = items as unknown[] as { id?: unknown; kind?: unknown; gone?: unknown }[];
  const there = new Set(before.items.map((item) => item.id));
  const stays = named.filter((item) => typeof item?.id === 'string' && item.gone !== true) as { id: string; kind?: unknown }[];
  for (const { id, kind } of stays) if (!there.has(id) && kind === undefined) throw new BoardError(`There is no item "${id}" on the board now. Read it again. A new one needs "kind", "x" and "y"`);
  const next = patchBoard(before, JSON.stringify({ board: 1, parts, items }));
  const kept = new Set(next.items.map((item) => item.id));
  // A line to what is not there is left out of a board. Whoever names it is told.
  for (const { id } of stays) if (!kept.has(id)) throw new BoardError(`Line "${id}": its "from" or "to" is no item on the board`);
  return next;
}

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

/** The board as it is this moment: what people have on their canvas, or else the code in the text. */
export async function readBoard({ store, texts, widgets }: Boards, body: string, which: string): Promise<string> {
  const codes: Codes = new Map();
  await fetched(widgets, codes, [widgetName(which) ?? '']);
  for (;;) {
    // A copy, so nothing that is done to it here is kept.
    const doc = store.doc(body);
    if (await fetched(widgets, codes, widgetsIn(texts.fragment(doc)).map(nameOf))) continue;
    try {
      const board = pick(standing(texts.fragment(doc), codes), which, codes);
      const map = doc.getMap(liveName(board.id));
      return short(readLive(map) ? doc.transact(() => joined(map, board)) : { ...boardFrom(board.code), id: board.id });
    } catch (error) {
      return plainly(error);
    }
  }
}

/** How often a picture is taken again, where people change the board while it is taken. */
const AGAIN = 3;

/** Agents that change boards of one text take turns, so that none takes a picture without what another just did. */
const turns = new Map<string, Promise<unknown>>();
async function inTurn<Value>(body: string, work: () => Promise<Value>): Promise<Value> {
  const before = turns.get(body);
  const mine = (async () => { await before?.catch(() => {}); return work(); })();
  turns.set(body, mine);
  try { return await mine; } finally { if (turns.get(body) === mine) turns.delete(body); }
}

/** What came of a change. `own`: the change itself and the text just before it, for whoever may take it back. */
export interface Changed { id: string; src: string; own?: { before: Uint8Array; update: Uint8Array; was: string[] } }

/**
 * Changes a board in a text, naming only what changes, and writes nothing where
 * that is how it already is. `still`: asked once more after the last wait, and
 * throws where the change may no longer be made.
 */
export const changeBoard = (boards: Boards, body: string, which: string, said: unknown, by: string, still?: () => void): Promise<Changed> => inTurn(body, () => change(boards, body, which, said, by, still));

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

/** `said` null: nothing is changed, only the picture brought up to the map. */
async function change({ store, texts, widgets }: Boards, body: string, which: string, said: unknown, by: string, still?: () => void): Promise<Changed> {
  const codes: Codes = new Map();
  await fetched(widgets, codes, [widgetName(which) ?? '']);
  let picture = { code: '', src: '' };
  try {
    for (let taken = 0; ;) {
      const { state } = store.body(body);
      const doc = store.docFrom(state);
      if (await fetched(widgets, codes, widgetsIn(texts.fragment(doc)).map(nameOf))) continue;
      const board = pick(standing(texts.fragment(doc), codes), which, codes);
      const map = doc.getMap(liveName(board.id));
      const since = Y.encodeStateVector(doc);
      const [was, next] = doc.transact(() => {
        const live = joined(map, board);
        return [live, said === null ? live : { ...patched(live, said), id: board.id }] as const;
      });
      if (boardCode(next) === (said === null ? boardCode({ ...boardFrom(board.code), id: board.id }) : boardCode(was))) return { id: board.id, src: String(board.places[0]!.getAttribute('src')) };
      const code = boardCode(next);
      if (picture.code !== code && taken < AGAIN) {
        picture = { code, src: (await widgets.make(code, board.title)).src };
        taken += 1;
        // What others did while it was made is in the text by now: look again.
        continue;
      }
      still?.();
      const old = board.places.map((node) => String(node.getAttribute('src')));
      // From here on nothing waits, so nobody comes between. Beginning the map is apart from
      // the change itself: taking that back leaves the board begun, with all that people did.
      const [before, begun] = [Y.encodeStateAsUpdate(doc), Y.encodeStateVector(doc)];
      doc.transact(() => {
        writeLive(map, next);
        // Where people go on faster than a picture is taken, it is a little behind the map, which the next one mends.
        tookLive(map, picture.code);
        for (const node of board.places) node.setAttribute('src', picture.src);
      });
      const update = Y.encodeStateAsUpdate(doc, since);
      store.room(state.length + update.length);
      if (store.write(body, update, by) === null) throw missing('That post is gone.');
      return { id: board.id, src: picture.src, own: { before, update: Y.encodeStateAsUpdate(doc, begun), was: old } };
    }
  } catch (error) {
    return plainly(error);
  }
}
