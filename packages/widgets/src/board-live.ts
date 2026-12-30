// A board that is being worked on lies in the document of the post it stands
// in, so that it is shared, kept and allowed as the words around it are. The
// code in the text is what readers get: a picture of it, taken as it goes.
//
// All of it is one flat map, a key for each thing said of each item, so that two
// who change different things of one item both keep what they did. The words of
// an item are a text of their own in there, so that two who write in it both keep
// what they wrote. It is put there with the item and stays as long as that does:
// no two can each make one that only one of which stays.

import * as Y from 'yjs';

import { edits } from '../../merge/src/words.ts';
import { changeIn } from '../../merge/src/yjs.ts';
import { moved, ROWED, type Splice } from './board-rows.ts';
import { boardCode, boardFrom, itemFrom, mergeBoards, WORDS, type Board, type Custom, type Item } from './board.ts';

/** The name of the map in the post's document: `doc.getMap(liveName(id))`. */
export const liveName = (id: string): string => `board:${id}`;

/**
 * The code of the picture the map was last brought together with. What differs
 * from it in the text came from elsewhere. It is held as bytes: nobody wrote
 * it, so two who set it at once have lost each other no words.
 */
const BASE = 'base';
/** The code that was last known to stand in the text; null where nobody has begun on the board here. */
export const baseOf = (map: Y.Map<unknown>): string | null => { const held = map.get(BASE); return held instanceof Uint8Array ? new TextDecoder().decode(held) : null; };
const setBase = (map: Y.Map<unknown>, code: string) => { map.set(BASE, new TextEncoder().encode(code)); };
/** Between an item's id and what is said of it, and before the name of a part. Neither can be in an id. */
const OF = '\u001f';
const PART = '\u001e';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Where a thing is and how large it is are one key each. A place is one thing,
// not two numbers that two people could each decide half of; and what a key held
// before is cleared away best where one writer set it many times running. And an
// outline is nothing without the size it was drawn at.
const PAIRS = [['at', 'x', 'y'], ['size', 'w', 'h'], ['outline', 'd', 'view']] as const;

/** An item as its keys say it. */
function told(said: Record<string, unknown>): Record<string, unknown> {
  const out = { ...said };
  for (const [key, one, other] of PAIRS) {
    const pair = out[key];
    if (!Array.isArray(pair)) continue;
    [out[one], out[other]] = pair as unknown[];
    delete out[key];
  }
  return out;
}
/** The keys that say an item. */
function stored(item: Item): Record<string, unknown> {
  const out = { ...item } as unknown as Record<string, unknown>;
  for (const [key, one, other] of PAIRS) {
    if (out[one] === undefined) continue;
    out[key] = [out[one], out[other]];
    delete out[one];
    delete out[other];
  }
  return out;
}

/** Each item's keys, as they are in the map. Its words as far as an item holds any: more, as two can write between them, stays where it is. */
function keysOf(map: Y.Map<unknown>): Map<string, Record<string, unknown>> {
  const all = new Map<string, Record<string, unknown>>();
  for (const [key, value] of map.entries()) {
    const at = key.indexOf(OF);
    if (at < 1) continue;
    const id = key.slice(0, at);
    const item = all.get(id) ?? { id };
    item[key.slice(at + 1)] = value instanceof Y.Text ? value.toString().slice(0, WORDS) : value;
    all.set(id, item);
  }
  return all;
}

/** Whether a map was begun in this document for the board of an id. For `boardIds`. */
export const begunIn = (doc: Y.Doc) => (id: string): boolean => doc.share.has(liveName(id)) && baseOf(doc.getMap(liveName(id))) !== null;

/** The board as it is now, the lowest item first; null where nobody has begun on it here. */
export function readLive(map: Y.Map<unknown>): Board | null {
  const base = baseOf(map);
  if (base === null) return null;
  const parts: NonNullable<Board['parts']> = {};
  for (const [key, value] of map.entries()) if (key.startsWith(PART)) parts[key.slice(1)] = value as Custom;
  const items: { z: number; item: Item }[] = [];
  for (const said of keysOf(map).values()) {
    // What is left of an item that one took away while another changed it is no item.
    try { items.push({ z: typeof said.z === 'number' ? said.z : 0, item: itemFrom(told(said), parts) }); } catch { continue; }
  }
  items.sort((a, b) => a.z - b.z || (a.item.id < b.item.id ? -1 : 1));
  const there = new Set(items.filter(({ item }) => item.kind !== 'line').map(({ item }) => item.id));
  const whole = items.map(({ item }) => item).filter((item) => item.kind !== 'line' || [(item as { from: unknown }).from, (item as { to: unknown }).to].every((end) => typeof end !== 'string' || there.has(end)));
  const { id } = boardFrom(base);
  return { board: 1, ...(id ? { id } : {}), ...(Object.keys(parts).length ? { parts } : {}), items: whole };
}

/**
 * Does `back`, which takes back or does again what one did here, and leaves no
 * thing half. Where two said one thing of an item at once, as where it is, the
 * one who takes theirs back gets neither the other's, which gave way to it, nor
 * what was before, which the other had put aside: nothing would be said of it at
 * all, and without a place it is no item. There it stays as it was.
 */
export function takenBack(map: Y.Map<unknown>, back: () => void): void {
  const before = [...map.entries()].filter(([key]) => key.indexOf(OF) > 0);
  const had = keysOf(map);
  back();
  const now = keysOf(map);
  const parts = readLive(map)?.parts;
  // Its words are there as long as the item is (above).
  const half = new Set([...now].filter(([id, said]) => {
    if (said.text === undefined) return false;
    // Without a size it would be read as one of the usual size.
    if (['z', 'size'].some((key) => said[key] === undefined && had.get(id)?.[key] !== undefined)) return true;
    try { itemFrom(told(said), parts); return false; } catch { return true; }
  }).map(([id]) => id));
  const lacking = before.filter(([key, value]) => !map.has(key) && !(value instanceof Y.Text) && half.has(key.slice(0, key.indexOf(OF))));
  if (lacking.length) map.doc!.transact(() => { for (const [key, value] of lacking) map.set(key, value); });
}

/** Makes the words at this key say `next`, touching no more of them than differs. `made`: the item is new here. */
function setWords(map: Y.Map<unknown>, key: string, next: string, made: boolean): void {
  const held = map.get(key);
  if (held instanceof Y.Text) {
    const now = held.toString();
    if (next === now.slice(0, WORDS)) return;
    for (const { at, gone, put } of edits(now, next)) { held.delete(at, gone); held.insert(at, put); }
  } else if (made || next !== (held ?? '')) map.set(key, new Y.Text(next));
}

/** Writes into the map what of `next` differs from it, and no more. Call it inside a transaction of the document. */
export function writeLive(map: Y.Map<unknown>, next: Board): void {
  const now = keysOf(map);
  const set = (key: string, value: unknown) => { if (value === undefined) map.delete(key); else if (!same(map.get(key), value)) map.set(key, value); };
  const ids = new Set(next.items.map((item) => item.id));
  for (const [id, said] of now) if (!ids.has(id)) for (const field of Object.keys(said)) if (field !== 'id') map.delete(`${id}${OF}${field}`);
  // What lies on what: an item keeps its number where the order allows, so that putting one in moves no other.
  // Two put in at once can have one number: they lie by their ids, as `readLive` has them, and stay so.
  let top = -Infinity;
  let under = '';
  for (const item of next.items) {
    const was = now.get(item.id);
    const holds = typeof was?.z === 'number' && (was.z > top || (was.z === top && item.id > under));
    const z = holds ? was.z as number : Number.isFinite(top) ? Math.floor(top) + 1 : 0;
    [top, under] = [z, item.id];
    const says = stored(item);
    for (const field of new Set([...Object.keys(was ?? {}), ...Object.keys(says), 'z', ...(was ? [] : ['text'])])) {
      if (field === 'text') setWords(map, `${item.id}${OF}${field}`, (says.text as string | undefined) ?? '', !was);
      else if (field !== 'id') set(`${item.id}${OF}${field}`, field === 'z' ? z : says[field]);
    }
  }
  for (const [name, part] of Object.entries(next.parts ?? {})) set(`${PART}${name}`, part);
  for (const key of map.keys()) if (key.startsWith(PART) && !Object.hasOwn(next.parts ?? {}, key.slice(1))) map.delete(key);
}

/** A number for a text, the same wherever it is worked out. */
const numberOf = (text: string): number => {
  let number = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) number = Math.imul(number ^ text.charCodeAt(index), 0x01000193);
  return number >>> 0;
};

const nameOfMap = (map: Y.Map<unknown>): string => [...map.doc!.share].find(([, type]) => (type as unknown) === map)![0];

/**
 * Fills a map nobody began on. Written as if by one writer that is made of the
 * code, so that two who begin at once write the very same, and what one of them
 * changes before the other's arrives is not undone by it.
 */
function seed(map: Y.Map<unknown>, board: Board, code: string): void {
  const doc = map.doc!;
  const name = nameOfMap(map);
  const made = new Y.Doc();
  made.clientID = numberOf(code);
  made.transact(() => { const to = made.getMap(name); setBase(to, code); writeLive(to, board); });
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(made));
  made.destroy();
}

/**
 * A map from before words were texts of their own holds them as strings, and
 * for some items nothing. Each gets its text here, written as if by one writer
 * that is made of what was there, so that two who do it at once write the very
 * same, and neither writes into one that does not stay.
 */
export function readyLive(map: Y.Map<unknown>): void {
  const lacking = [...keysOf(map).values()].filter((said) => typeof said.kind === 'string' && !(map.get(`${said.id as string}${OF}text`) instanceof Y.Text));
  if (!lacking.length) return;
  const doc = map.doc!;
  const made = new Y.Doc();
  Y.applyUpdate(made, Y.encodeStateAsUpdate(doc));
  const to = made.getMap(nameOfMap(map));
  const change = changeIn(made, () => {
    for (const { id } of lacking) {
      const key = `${id as string}${OF}text`;
      // What this takes the place of, or else what began the item.
      const before = (to._map.get(key) ?? to._map.get(`${id as string}${OF}kind`))!.id;
      made.clientID = numberOf(`${key}:${before.client}:${before.clock}`);
      const held = to.get(key);
      to.set(key, new Y.Text(typeof held === 'string' ? held : ''));
    }
  });
  Y.applyUpdate(doc, change!);
  made.destroy();
}

/**
 * Brings the map and the code in the text together, and gives the board as it
 * then is. A map nobody began on is filled from the code. Code that is not what
 * the map was brought together with was written by somebody else, an agent, say:
 * what they changed goes in, and what was changed here meanwhile stays.
 * Call it inside a transaction of the document.
 */
export function joinLive(map: Y.Map<unknown>, code: string): Board {
  const base = baseOf(map);
  const given = boardFrom(code);
  const said = boardCode(given);
  if (base === null) seed(map, given, said);
  else readyLive(map);
  if (base !== null && base !== said) {
    const next = mergeBoards(boardFrom(base), readLive(map)!, given);
    setBase(map, said);
    writeLive(map, next);
  }
  return readLive(map)!;
}

/** That `code` is now what the text holds: the picture that was just taken of the map. Call it inside a transaction. */
export function tookLive(map: Y.Map<unknown>, code: string): void { if (baseOf(map) !== code) setBase(map, code); }

/**
 * A row of one thing moved to stand in another place, in it or in another of its
 * kind: a card to another column. Only that line is taken and put, so that what
 * others write on the other lines at the same time stays. False where nothing
 * moved. Call it inside a transaction of the document.
 */
export function moveRow(map: Y.Map<unknown>, from: { id: string; row: number }, to: { id: string; row: number }): boolean {
  const kind = map.get(`${from.id}${OF}kind`);
  const [source, target] = [map.get(`${from.id}${OF}text`), map.get(`${to.id}${OF}text`)];
  if (typeof kind !== 'string' || !ROWED.has(kind) || map.get(`${to.id}${OF}kind`) !== kind || !(source instanceof Y.Text) || !(target instanceof Y.Text)) return false;
  const done = moved(kind, { text: source.toString(), row: from.row }, { text: target.toString(), row: to.row }, from.id === to.id);
  if (!done) return false;
  const splice = (words: Y.Text, all: Splice[]) => { for (const { at, gone, put } of all) { words.delete(at, gone); words.insert(at, put); } };
  splice(source, done.from);
  splice(target, done.to);
  return true;
}

/** Who last changed the board from outside the canvas, which things, and when. */
export interface Signed { by: string; ids: string[]; at: number }
const BY = 'by';
/** Call it inside a transaction, with the change itself. */
export const signLive = (map: Y.Map<unknown>, by: string, ids: string[]): void => { map.set(BY, { by, ids, at: Date.now() } satisfies Signed); };
export function signedBy(map: Y.Map<unknown>): Signed | null {
  const said = map.get(BY) as Partial<Signed> | undefined;
  return said && typeof said.by === 'string' && typeof said.at === 'number' && Array.isArray(said.ids) ? { by: said.by, at: said.at, ids: said.ids.filter((id) => typeof id === 'string') } : null;
}
