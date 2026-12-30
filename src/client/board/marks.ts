// What an agent changed while the board is open is marked for a moment, with its
// name. Who and what stands in the board's map, beside the change itself.

import type { Graph } from '@antv/x6';
import type * as Y from 'yjs';

import { signedBy } from '#widgets/board-live.ts';

/** So long a mark stays. */
const STAYS_MS = 5000;

/** Where on the board, in its own points. */
export interface Spot { id: string; x: number; y: number; width: number; height: number }
export interface Mark { at: number; by: string; spots: Spot[] }

export function keepMarks(map: Y.Map<unknown>, graph: Graph, show: (marks: Mark[]) => void) {
  /** What had been changed before it was opened is no news, and no more what a change taken back leaves standing. */
  let latest = signedBy(map)?.at ?? 0;
  let marks: Mark[] = [];
  let due: { at: number; by: string; ids: string[]; was: Spot[] } | null = null;
  const timers = new Set<number>();

  const spots = (ids: string[]): Spot[] => ids.flatMap((id) => {
    // A name that every object has would be taken for a cell.
    const cell = id in {} ? null : graph.getCellById(id);
    if (!cell) return [];
    const { x, y, width, height } = cell.isNode() ? cell.getBBox() : graph.getCellsBBox([cell])!;
    return [{ id, x, y, width, height }];
  });
  // Told in the same moment as the change, which is not on the graph yet: what is taken away is still there.
  const heard = () => {
    const said = signedBy(map);
    if (!said || said.at <= latest) return;
    latest = said.at;
    due = { ...said, was: spots(said.ids) };
  };
  map.observe(heard);

  return {
    /** What others did is on the graph now. */
    followed: () => {
      if (!due) return;
      const { at, by, ids, was } = due;
      due = null;
      const now = spots(ids);
      const gone = was.filter(({ id }) => !now.some((spot) => spot.id === id));
      marks = [...marks, { at, by, spots: [...now, ...gone] }];
      show(marks);
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        marks = marks.filter((mark) => mark.at !== at);
        show(marks);
      }, STAYS_MS);
      timers.add(timer);
    },
    stop: () => {
      map.unobserve(heard);
      for (const timer of timers) window.clearTimeout(timer);
    },
  };
}
