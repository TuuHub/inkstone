// A card, a row or a box of a list, taken by itself: dragged to another place
// in it or into another of its kind, and a box pressed to tick it. The thing
// they are on is taken by the rest of it.

import type { Cell, Graph } from '@antv/x6';

import { ROWED } from '#widgets/board-rows.ts';
import type { Node } from '#widgets/board.ts';
import { hear } from './pointer.ts';

/** How each kind draws its rows (board-kinds), by kind. */
const ROWS: Record<string, string> = { kanban: '.ink-kanban li', list: '.ink-list li', checklist: '.ink-checklist li' };
/** So far a pointer goes before what it holds is dragged. */
const SLOP = 5;
/** And so near a box counts as on it, for a finger as well. */
const NEAR = 8;

export interface Place { id: string; row: number }
interface Held extends Place { x: number; y: number; box: boolean; element: HTMLElement; kind: string; /** How the rows read when it was pressed. */ then: string[]; ghost: HTMLElement | null; mark: HTMLElement | null }

const inside = (box: DOMRect, x: number, y: number, near = 0) => x >= box.left - near && x <= box.right + near && y >= box.top - near && y <= box.bottom + near;

/**
 * Where the row that was pressed stands now, or -1. Others write meanwhile:
 * where the list reads otherwise, it is the one row that reads as it did, and
 * none where that could be another.
 */
const stands = (then: readonly string[], now: readonly string[], row: number): number => {
  if (then.length === now.length && then.every((one, at) => one === now[at])) return row;
  const only = (rows: readonly string[]) => rows.indexOf(then[row]!) === rows.lastIndexOf(then[row]!);
  return only(then) && only(now) ? now.indexOf(then[row]!) : -1;
};

export interface Rows {
  /** Whether a row of this thing is held, so that the thing itself stays where it is. */
  holds: (id: string) => boolean;
  /** Whether the last press was on a box. */
  boxed: () => boolean;
  stop: () => void;
}

export function keepRows(stage: HTMLElement, graph: Graph, asked: { /** Puts on the graph what others did and is not on it yet. */ catchUp: () => void; tick: (cell: Cell, row: number) => void; move: (from: Place, to: Place) => void }): Rows {
  let held: Held | null = null;
  let boxed = false;
  /** Whether a pointer is down. After a finger is lifted, the graph is told of a press once more, by a mouse that is not there. */
  let pressed = false;
  /** Which pointer went down last, which is the one a press that the graph tells of is of. */
  let pointer = 0;
  /** Stops hearing the one that holds a row. */
  let release = () => {};

  const rowsIn = (cell: Cell, kind: string) => [...graph.findViewByCell(cell)?.container.querySelectorAll<HTMLElement>(ROWS[kind]!) ?? []];

  graph.on('node:mousedown', ({ e, node }) => {
    if (!pressed) return;
    boxed = false;
    // Held by one pointer, a row is not taken by another.
    if (held) return;
    const { kind } = node.getData<Node>();
    const event = e.originalEvent as PointerEvent | TouchEvent;
    if (!ROWED.has(kind) || event.shiftKey || event.ctrlKey || event.metaKey || ('button' in event && event.button > 0)) return;
    const [x, y] = [e.clientX, e.clientY];
    const rows = rowsIn(node, kind);
    const row = rows.findIndex((one) => inside(one.getBoundingClientRect(), x, y));
    if (row < 0) return;
    const box = kind === 'checklist' && inside(rows[row]!.querySelector('.astryx-checkbox-indicator')!.getBoundingClientRect(), x, y, NEAR);
    boxed = box;
    held = { id: node.id, row, x, y, box, element: rows[row]!, kind, then: rows.map((one) => one.textContent ?? ''), ghost: null, mark: null };
    release = hear(globalThis as unknown as EventTarget, pointer, move, up);
  });

  /** Where it would go: before which row of which thing of its kind, and where that shows. */
  const over = (x: number, y: number): { to: Place; line: [left: number, top: number, width: number] } | null => {
    const cell = graph.getNodes()
      .filter((node) => node.getData<Node>().kind === held!.kind)
      .toSorted((a, b) => b.getZIndex()! - a.getZIndex()!)
      .find((node) => { const view = graph.findViewByCell(node)?.container.querySelector('.ink-body'); return view && inside(view.getBoundingClientRect(), x, y); });
    if (!cell) return null;
    const rows = rowsIn(cell, held!.kind).map((row) => row.getBoundingClientRect());
    const found = rows.findIndex((row) => y < row.top + row.height / 2);
    const row = found < 0 ? rows.length : found;
    const whole = graph.findViewByCell(cell)!.container.querySelector('.ink-body')!.getBoundingClientRect();
    const beside = rows[row] ?? rows.at(-1);
    const top = rows[row] ? rows[row].top - 2 : rows.at(-1) ? rows.at(-1)!.bottom + 2 : whole.bottom - 8;
    return { to: { id: cell.id, row }, line: [beside?.left ?? whole.left + 8, top, beside?.width ?? whole.width - 16] };
  };

  const drop = () => {
    release();
    held?.ghost?.remove();
    held?.mark?.remove();
    held?.element.removeAttribute('data-taken');
    held = null;
  };
  const move = (event: PointerEvent) => {
    if (!held) return;
    if (!held.ghost) {
      if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < SLOP) return;
      held.ghost = document.createElement('div');
      held.ghost.className = 'ink-taken';
      held.ghost.textContent = held.element.textContent;
      held.mark = document.createElement('div');
      held.mark.className = 'ink-goes';
      held.element.setAttribute('data-taken', '');
      // The line under what is carried.
      stage.parentElement!.append(held.mark, held.ghost);
    }
    const from = stage.parentElement!.getBoundingClientRect();
    const zoom = graph.zoom();
    Object.assign(held.ghost.style, { left: `${event.clientX - from.left}px`, top: `${event.clientY - from.top}px`, width: `${held.element.offsetWidth * zoom}px`, fontSize: `${14 * zoom}px` });
    const at = over(event.clientX, event.clientY);
    held.mark!.hidden = !at;
    if (at) Object.assign(held.mark!.style, { left: `${at.line[0] - from.left}px`, top: `${at.line[1] - from.top}px`, width: `${at.line[2]}px` });
  };
  const up = (event: PointerEvent) => {
    if (!held) return;
    // Taken away by the system, it does nothing.
    if (event.type === 'pointercancel') return drop();
    asked.catchUp();
    const { id, row: was, box, ghost, element, kind, then } = held;
    const cell = graph.getCellById(id);
    const rows = cell ? rowsIn(cell, kind) : [];
    const row = stands(then, rows.map((one) => one.textContent ?? ''), was);
    const to = ghost ? over(event.clientX, event.clientY)?.to : undefined;
    drop();
    if (row < 0) return;
    if (ghost) { if (to) asked.move({ id, row }, to); }
    // One that another has ticked, or unticked, by now is left as they have it.
    else if (box && rows[row]!.hasAttribute('data-done') === element.hasAttribute('data-done')) asked.tick(cell!, row);
  };
  const down = (event: PointerEvent) => {
    pressed = true;
    pointer = event.pointerId;
    // A press that is on no thing, as on a line, is on no box.
    boxed = false;
    // A second finger is no drag of a row.
    if (held && event.pointerType === 'touch' && !event.isPrimary) drop();
  };
  const lifted = () => { pressed = false; };
  addEventListener('pointerup', lifted);
  addEventListener('pointercancel', lifted);
  addEventListener('pointerdown', down, true);

  return {
    holds: (id) => held?.id === id,
    boxed: () => boxed,
    stop: () => {
      drop();
      removeEventListener('pointerup', lifted);
      removeEventListener('pointercancel', lifted);
      removeEventListener('pointerdown', down, true);
    },
  };
}
