// The graph and the board's shared map, kept the same: what is done on the graph
// goes into the map at once, only what was changed of each thing, and what
// others put there is followed without anything else being drawn again. What was
// done here can be taken back, and nothing of what others did.

import type { Cell, Graph } from '@antv/x6';
import * as Y from 'yjs';

import { mergeKept } from '#merge/words.ts';
import { moveRow, readLive, takenBack, writeLive } from '#widgets/board-live.ts';
import { draw, edgeOf, itemOf, nodeOf, redraw, sameShape, tidy } from '#widgets/board-draw.ts';
import { fits, type Box } from '#widgets/board-routes.ts';
import { itemFrom, PARTS, WORDS, type Board, type Item, type Line, type Node } from '#widgets/board.ts';

/** Where what is done here comes from. */
const HAND = Symbol('hand');
/** No more often than this while something is dragged. */
const BEAT_MS = 30;
/** What of a cell says where it is. */
const PLACED = ['position', 'size', 'angle', 'source', 'target'] as const;
type Placed = (typeof PLACED)[number];

/** How far from its number in the list a thing lies on the graph, as board-draw.ts puts it there: frames under all, and lines under what they join. */
const layerOf = (kind: string): number => (kind === 'frame' ? -10_000 : kind === 'line' ? -5000 : 0);
const zOf = (cell: Cell): number => (cell.getZIndex() ?? 0) - layerOf(itemOf(cell).kind);
/** Puts these on top of what lies under `from`, keeping which of them lies on which. */
export const raise = (cells: Cell[], from: number): void => cells.toSorted((a, b) => zOf(a) - zOf(b)).forEach((cell, index) => cell.setZIndex(from + index + layerOf(itemOf(cell).kind)));

/**
 * What a drag of a handle makes of several things, step after step. `was`: they
 * as they were when it began. What it gives for `next`, made out of those, is
 * what to draw, where they are `now`: only what the drag has changed is taken
 * from it, so that what others changed meanwhile stays.
 */
export function gesture(was: readonly Item[]): (next: readonly Item[], now: readonly Item[]) => Item[] {
  const before = new Map(was.map((item) => [item.id, item as unknown as Record<string, unknown>]));
  /** By thing, the fields the drag has changed: put back where they began, they are still its own. */
  const own = new Map<string, Set<string>>();
  return (next, now) => {
    const made = new Map(next.map((item) => [item.id, item as unknown as Record<string, unknown>]));
    return now.flatMap((item) => {
      const [from, to] = [before.get(item.id), made.get(item.id)];
      if (!from || !to) return [];
      const fields = own.get(item.id) ?? new Set();
      own.set(item.id, fields);
      for (const field of new Set([...Object.keys(from), ...Object.keys(to)])) if (JSON.stringify(from[field]) !== JSON.stringify(to[field])) fields.add(field);
      const out = { ...item } as unknown as Record<string, unknown>;
      for (const field of fields) if (to[field] === undefined) delete out[field]; else out[field] = to[field];
      return [out as unknown as Item];
    });
  };
}

/** Whether a board reads this as a thing. One that it does not is gone for whoever reads the board next. Words are read as far as a thing holds any (board-live.ts). */
export const reads = (item: Item, parts: Board['parts']): boolean => {
  try { itemFrom({ ...item, text: item.text?.slice(0, WORDS) }, parts); return true; } catch { return false; }
};

export interface Live {
  /** Writes what was done and is not written yet. */
  flush: () => void;
  /** And puts on the graph, now, what others did and is not on it yet. */
  catchUp: () => void;
  /** What comes now is taken back apart from what came before. Not where it goes on with `run`, as one press of an arrow does with the last. */
  step: (run?: string) => void;
  /** A row of one thing put elsewhere (`moveRow`, board-live.ts). */
  move: (from: { id: string; row: number }, to: { id: string; row: number }) => void;
  undo: () => void;
  redo: () => void;
  /** From now on what is moved here is remembered. Gives what takes that back, and nothing that others did. */
  mark: () => () => void;
  /** The number above those of all the things. */
  top: () => number;
  stop: () => void;
}

interface Asked {
  /** Something was done here, and is in the map. */
  done: () => void;
  /** What others did is on the graph. */
  followed: () => void;
  /** The components the board brings are others now. */
  parted: (parts: Board['parts']) => void;
  can: (undo: boolean, redo: boolean) => void;
  /** What was done would have left a thing that no board takes, further out than anything can be, say. None of it is done. */
  refused: () => void;
  /** What the map says could not be drawn. */
  failed: (error: Error) => void;
}

/** What a cell says of its thing, with the number that says what it lies on. */
function record(cell: Cell): Record<string, unknown> {
  return Object.fromEntries(Object.entries({ ...itemOf(cell), z: zOf(cell) }).filter(([field, value]) => field !== 'id' && value !== undefined));
}

const boxesOf = (graph: Graph): Map<string, Box> => new Map(graph.getNodes().map((node) => {
  const [{ x, y }, { width: w, height: h }] = [node.getPosition(), node.getSize()];
  return [node.id, { x, y, w, h }];
}));

/** `area`: what the graph is in, to know while the pointer is down on it. The board must have begun in the map. */
export function keepLive(graph: Graph, map: Y.Map<unknown>, area: HTMLElement, asked: Asked): Live {
  /** What each cell said when it and the map were last the same. */
  const had = new Map<string, Record<string, unknown>>();
  /** What of the map is on the graph, to draw no more than what changed. */
  const seen = new Map<string, string>();
  const touched = new Set<string>();
  let following = false;
  let [beat, next, last] = [0, 0, 0];
  /** A line that is being pulled out. It is nobody's business until it is let go. */
  let drawing: string | null = null;
  let held = false;
  /** The ways of the lines were left as they were while a hand was on the board. */
  let left = false;
  /** The step or drag that was said to go too far, once. */
  let told: string | null = null;
  let running = '';

  /** Where each thing stood when no hand was on it last. */
  let stood = new Map<string, Box>();
  /**
   * The sides a line was given hold while they lead to one another. One that did
   * until a thing was moved by hand, and does no longer, finds its own way.
   */
  const loosen = () => {
    const now = boxesOf(graph);
    for (const edge of graph.getEdges()) {
      const { fromSide, toSide, ...rest } = itemOf(edge) as Line;
      if (!fromSide || !toSide || typeof rest.from !== 'string' || typeof rest.to !== 'string') continue;
      const [a, b, c, d] = [stood.get(rest.from), stood.get(rest.to), now.get(rest.from), now.get(rest.to)];
      if (a && b && c && d && fits(a, b, fromSide, toSide) && !fits(c, d, fromSide, toSide)) redraw(edge, rest);
    }
    stood = now;
  };

  const flush = () => {
    window.clearTimeout(beat);
    beat = 0;
    if (!touched.size) return;
    // Not while it is pulled about: it may come back to where it was.
    if (!held) loosen();
    const pulled = new Set(held ? [...touched, ...(drawing ? [drawing] : [])] : []);
    const board = readLive(map)!;
    const items = new Map(board.items.map((item) => [item.id, item]));
    /** New ones, and those brought to the front. */
    const raised: [z: number, id: string][] = [];
    let changed = false;
    /** What each of these said before, and which of them are to be on the board. */
    const before: [id: string, was: Record<string, unknown> | undefined][] = [];
    const said: string[] = [];
    for (const id of touched) {
      if (id === drawing) continue;
      touched.delete(id);
      const cell = graph.getCellById(id);
      const was = had.get(id);
      before.push([id, was]);
      if (!cell) {
        if (was) changed = items.delete(id) || changed;
        had.delete(id);
        seen.delete(id);
        continue;
      }
      const now = record(cell);
      const fields = [...new Set([...Object.keys(was ?? {}), ...Object.keys(now)])].filter((field) => JSON.stringify(was?.[field]) !== JSON.stringify(now[field]));
      had.set(id, now);
      const current = items.get(id);
      if (!fields.length) continue;
      // Taken away by somebody else meanwhile, it is not brought back by being moved. Should they bring it back, it is as they have it.
      if (was && !current) { seen.delete(id); continue; }
      const item = { ...current, id } as unknown as Record<string, unknown>;
      for (const field of fields) if (field !== 'z') { if (now[field] === undefined) delete item[field]; else item[field] = now[field]; }
      // What another wrote in it since it was last looked at stays beside what was written here.
      if (was && fields.includes('text')) item.text = mergeKept(String(was.text ?? ''), String(now.text ?? ''), current?.text ?? '').text || undefined;
      items.set(id, item as unknown as Item);
      said.push(id);
      if (fields.includes('z')) raised.push([now.z as number, id]);
      changed = true;
    }
    // Here all that changes the board goes through, by whatever way it was done. All of it or none.
    if (said.some((id) => !reads(items.get(id)!, board.parts))) {
      for (const [id, was] of before) {
        if (was) had.set(id, was); else had.delete(id);
        // A hand that is still on it may bring it back: it is looked at again when it lets go, and nothing is drawn under it.
        if (held) touched.add(id); else seen.delete(id);
      }
      if (held) return;
      if (!running || told !== running) asked.refused();
      told = running;
      // As the board has it.
      follows();
      return;
    }
    for (const id of said) seen.delete(id);
    if (!changed) return;
    last = performance.now();
    // What moved may have brought two lines onto one another, or a thing over the words of one.
    const already = following;
    following = true;
    if (!tidy(graph, pulled)) left = true;
    following = already;
    const lifted = new Set(raised.map(([, id]) => id));
    const list = [
      ...board.items.flatMap(({ id }) => (lifted.has(id) || !items.has(id) ? [] : [items.get(id)!])),
      ...raised.toSorted(([a], [b]) => a - b).map(([, id]) => items.get(id)!),
    ];
    map.doc!.transact(() => writeLive(map, { ...board, items: list }), HAND);
    asked.done();
  };
  const soon = () => { beat ||= window.setTimeout(flush, Math.max(0, last + BEAT_MS - performance.now())); };

  let parts = JSON.stringify(readLive(map)!.parts ?? {});
  /** Puts on the graph what the map says, where the two differ. */
  const follow = () => {
    const board = readLive(map);
    if (!board) return;
    const want = new Set(board.items.map((item) => item.id));
    const brought = JSON.stringify(board.parts ?? {});
    if (brought !== parts) {
      parts = brought;
      asked.parted(board.parts);
      // What the board brings is drawn anew.
      for (const cell of graph.getNodes()) if (![...PARTS, 'html'].includes(itemOf(cell).kind)) graph.removeCell(cell);
    }
    for (const cell of graph.getCells()) {
      if (want.has(cell.id) || cell.id === drawing || !graph.getCellById(cell.id)) continue;
      graph.removeCell(cell);
      had.delete(cell.id);
      seen.delete(cell.id);
    }
    // What lies on what: a cell keeps its number where the order allows.
    const z = new Map<string, number>();
    let top = -1;
    for (const { id } of board.items) {
      const cell = graph.getCellById(id);
      const own = cell ? zOf(cell) : -1;
      top = own > top ? own : top + 1;
      z.set(id, top);
    }
    // The things first, so that the lines have something to join.
    for (const item of board.items.toSorted((a, b) => Number(a.kind === 'line') - Number(b.kind === 'line'))) {
      const said = JSON.stringify(item);
      const at = z.get(item.id)!;
      let cell = graph.getCellById(item.id);
      // Of another kind it is drawn anew where that takes another shape, and else stays what is held.
      if (cell && !sameShape(cell, item)) { graph.removeCell(cell); cell = null as never; }
      // Also a line that left the graph with a thing that it was joined to.
      if (!cell) cell = graph.addCell(item.kind === 'line' ? graph.createEdge(edgeOf(item as Line, at)) : graph.createNode(nodeOf(item as Node, at))) as never;
      else {
        if (cell.getZIndex() !== at + layerOf(item.kind)) cell.setZIndex(at + layerOf(item.kind));
        if (seen.get(item.id) !== said) redraw(cell, item);
      }
      seen.set(item.id, said);
      // What was done here and is not written yet stays to be seen as done.
      if (!touched.has(item.id)) had.set(item.id, record(graph.getCellById(item.id)!));
    }
  };
  const follows = () => {
    window.clearTimeout(next);
    next = 0;
    flush();
    following = true;
    try {
      graph.startBatch('live');
      follow();
      tidy(graph);
      graph.stopBatch('live');
      stood = boxesOf(graph);
      asked.followed();
    } catch (error) {
      asked.failed(error as Error);
    } finally {
      following = false;
    }
  };

  // What is there to begin with is put on all at once.
  const first = readLive(map)!;
  draw(graph, first.items);
  stood = boxesOf(graph);
  for (const item of first.items) {
    seen.set(item.id, JSON.stringify(item));
    had.set(item.id, record(graph.getCellById(item.id)!));
  }

  const touch = ({ cell }: { cell: Cell }) => {
    if (following) return;
    touched.add(cell.id);
    soon();
  };
  /** Since `mark`: where each thing stood before it was first moved here, by thing and by what of it. */
  let since: Map<string, { cell: Cell; key: Placed; was: unknown }> | null = null;
  const noted = PLACED.map((key) => [`cell:change:${key}`, ({ cell, previous }: { cell: Cell; previous: unknown }) => {
    if (!since) return;
    const name = `${cell.id} ${key}`;
    // What another has put elsewhere is theirs from then on.
    if (following) since.delete(name);
    else if (!since.has(name)) since.set(name, { cell, key, was: previous });
  }] as const);
  const mark = () => {
    since = new Map();
    return () => {
      const all = [...since?.values() ?? []];
      // Putting them back is not remembered, and what is moved after it is.
      since = null;
      for (const { cell, key, was } of all) if (graph.getCellById(cell.id) === cell) cell.setProp(key, (was ?? 0) as never);
      since = new Map();
    };
  };
  const added = (args: { cell: Cell }) => {
    if (!following && held && args.cell.isEdge()) drawing = args.cell.id;
    touch(args);
  };
  const events = ['cell:removed', 'cell:change:position', 'cell:change:size', 'cell:change:angle', 'cell:change:data', 'cell:change:zIndex', 'cell:change:source', 'cell:change:target'];
  graph.on('cell:added', added);
  for (const event of events) graph.on(event, touch);
  for (const [event, heard] of noted) graph.on(event, heard);
  const down = () => { held = true; };
  const up = () => {
    if (!held) return;
    held = false;
    // After the graph has heard of it too.
    window.setTimeout(() => {
      if (drawing || left || touched.size) { drawing = null; flush(); }
      loosen();
      if (!left) return;
      left = false;
      following = true;
      tidy(graph);
      following = false;
    });
  };
  area.addEventListener('pointerdown', down, true);
  addEventListener('pointerup', up, true);
  addEventListener('pointercancel', up, true);

  const undo = new Y.UndoManager(map, { trackedOrigins: new Set([HAND]), captureTimeout: Infinity });
  const can = () => asked.can(undo.undoStack.length > 0, undo.redoStack.length > 0);
  for (const event of ['stack-item-added', 'stack-item-popped', 'stack-item-updated', 'stack-cleared'] as const) undo.on(event, can);
  const heard = (_: unknown, { origin }: Y.Transaction) => { if (origin !== HAND) next ||= window.setTimeout(follows); };
  // Deep: the words of each item are a text of their own in there.
  map.observeDeep(heard);

  const step = (run = '') => {
    flush();
    if (!run || run !== running) undo.stopCapturing();
    running = run;
  };
  const take = (back: () => void) => {
    step();
    takenBack(map, back);
    follows();
    undo.stopCapturing();
    // What others have written over since is not taken back, and may leave nothing to take.
    can();
    asked.done();
  };
  return {
    flush,
    catchUp: follows,
    step,
    move: (from, to) => {
      step();
      if (!map.doc!.transact(() => moveRow(map, from, to), HAND)) return;
      follows();
      undo.stopCapturing();
      asked.done();
    },
    undo: () => take(() => undo.undo()),
    redo: () => take(() => undo.redo()),
    mark,
    top: () => Math.max(-1, ...graph.getCells().map(zOf)) + 1,
    stop: () => {
      drawing = null;
      flush();
      window.clearTimeout(next);
      map.unobserveDeep(heard);
      undo.destroy();
      graph.off('cell:added', added);
      for (const event of events) graph.off(event, touch);
      for (const [event, heard] of noted) graph.off(event, heard);
      area.removeEventListener('pointerdown', down, true);
      removeEventListener('pointerup', up, true);
      removeEventListener('pointercancel', up, true);
    },
  };
}
