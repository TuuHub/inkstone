// A board that is being worked on lies in the document of the post it stands
// in, so that it is shared, kept and allowed as the words around it are. The
// code in the text is what readers get: a picture of it, taken as it goes.
//
// All of it is one flat map, a key for each thing said of each item, so that two
// who change different things of one item both keep what they did, and no two
// can each make a container that only one of which stays.

import type * as Y from 'yjs';

import { boardCode, boardFrom, itemFrom, mergeBoards, type Board, type Custom, type Item } from './board.ts';

/** The name of the map in the post's document: `doc.getMap(liveName(id))`. */
export const liveName = (id: string): string => `board:${id}`;

/** The code of the picture the map was last brought together with. What differs from it in the text came from elsewhere. */
const BASE = 'base';
/** Between an item's id and what is said of it, and before the name of a part. Neither can be in an id. */
const OF = '\u001f';
const PART = '\u001e';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Each item's keys, as they are in the map. */
function keysOf(map: Y.Map<unknown>): Map<string, Record<string, unknown>> {
  const all = new Map<string, Record<string, unknown>>();
  for (const [key, value] of map.entries()) {
    const at = key.indexOf(OF);
    if (at < 1) continue;
    const id = key.slice(0, at);
    const item = all.get(id) ?? { id };
    item[key.slice(at + 1)] = value;
    all.set(id, item);
  }
  return all;
}

/** The board as it is now, the lowest item first; null where nobody has begun on it here. */
export function readLive(map: Y.Map<unknown>): Board | null {
  const base = map.get(BASE);
  if (typeof base !== 'string') return null;
  const parts: NonNullable<Board['parts']> = {};
  for (const [key, value] of map.entries()) if (key.startsWith(PART)) parts[key.slice(1)] = value as Custom;
  const items: { z: number; item: Item }[] = [];
  for (const said of keysOf(map).values()) {
    // What is left of an item that one took away while another changed it is no item.
    try { items.push({ z: typeof said.z === 'number' ? said.z : 0, item: itemFrom(said, parts) }); } catch { continue; }
  }
  items.sort((a, b) => a.z - b.z || (a.item.id < b.item.id ? -1 : 1));
  const there = new Set(items.filter(({ item }) => item.kind !== 'line').map(({ item }) => item.id));
  const whole = items.map(({ item }) => item).filter((item) => item.kind !== 'line' || [(item as { from: unknown }).from, (item as { to: unknown }).to].every((end) => typeof end !== 'string' || there.has(end)));
  const { id } = boardFrom(base);
  return { board: 1, ...(id ? { id } : {}), ...(Object.keys(parts).length ? { parts } : {}), items: whole };
}

/** Writes into the map what of `next` differs from it, and no more. Call it inside a transaction of the document. */
export function writeLive(map: Y.Map<unknown>, next: Board): void {
  const now = keysOf(map);
  const set = (key: string, value: unknown) => { if (value === undefined) map.delete(key); else if (!same(map.get(key), value)) map.set(key, value); };
  const ids = new Set(next.items.map((item) => item.id));
  for (const [id, said] of now) if (!ids.has(id)) for (const field of Object.keys(said)) if (field !== 'id') map.delete(`${id}${OF}${field}`);
  // What lies on what: an item keeps its number where the order allows, so that putting one in moves no other.
  let top = -Infinity;
  for (const item of next.items) {
    const was = now.get(item.id);
    const z = typeof was?.z === 'number' && was.z > top ? was.z : Number.isFinite(top) ? Math.floor(top) + 1 : 0;
    top = z;
    for (const field of new Set([...Object.keys(was ?? {}), ...Object.keys(item), 'z'])) {
      if (field !== 'id') set(`${item.id}${OF}${field}`, field === 'z' ? z : (item as unknown as Record<string, unknown>)[field]);
    }
  }
  for (const [name, part] of Object.entries(next.parts ?? {})) set(`${PART}${name}`, part);
}

/**
 * Brings the map and the code in the text together, and gives the board as it
 * then is. A map nobody began on is filled from the code. Code that is not what
 * the map was brought together with was written by somebody else, an agent, say:
 * what they changed goes in, and what was changed here meanwhile stays.
 * Call it inside a transaction of the document.
 */
export function joinLive(map: Y.Map<unknown>, code: string): Board {
  const base = map.get(BASE);
  const given = boardFrom(code);
  const said = boardCode(given);
  if (base !== said) {
    const next = typeof base === 'string' ? mergeBoards(boardFrom(base), readLive(map)!, given) : given;
    map.set(BASE, said);
    writeLive(map, next);
  }
  return readLive(map)!;
}

/** That `code` is now what the text holds: the picture that was just taken of the map. Call it inside a transaction. */
export function tookLive(map: Y.Map<unknown>, code: string): void { if (map.get(BASE) !== code) map.set(BASE, code); }
