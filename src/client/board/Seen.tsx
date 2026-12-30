// The others on the same board: where their pointers are, and what they hold,
// each with their name, and what an agent has just changed, with its own. Drawn
// over the graph, which holds nothing of it.

import type { Graph } from '@antv/x6';
import * as React from 'react';

import { nameOf, useWorld } from '../library.tsx';
import { hueOf, type Other } from '../others.ts';
import type { Mark } from './marks.ts';

/** Says that the graph is not as it was, once a frame at most. */
export function signal() {
  const listeners = new Set<() => void>();
  let [version, frame] = [0, 0];
  return {
    version: () => version,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    tick: () => { frame ||= requestAnimationFrame(() => { frame = 0; version += 1; for (const listener of listeners) listener(); }); },
  };
}
export type Signal = ReturnType<typeof signal>;

const NOBODY: Other[] = [];
const nothing = () => () => undefined;

export function Seen({ graph, body, board, view, marks }: { graph: React.RefObject<Graph | null>; body: string; board: string; view: Signal; marks: Mark[] }) {
  const world = useWorld();
  const { others, library } = world;
  const there = React.useSyncExternalStore(others?.subscribeBoards ?? nothing, () => others?.on(body, board) ?? NOBODY);
  React.useSyncExternalStore(view.subscribe, view.version);
  const at = graph.current;
  if (!at || (!there.length && !marks.length)) return null;
  return (
    <div className="ink-seen-all">
      {marks.map((mark) => (
        <div key={mark.at} className="ink-seen ink-changed" style={{ '--hue': hueOf(mark.by, library.people) } as React.CSSProperties}>
          {mark.spots.map(({ id, x, y, width, height }, index) => {
            const box = at.localToGraph({ x, y, width, height });
            return <div key={id} className="ink-seen-box" style={{ translate: `${box.x}px ${box.y}px`, width: box.width, height: box.height }}>{index === 0 && <span className="ink-seen-name">{mark.by}</span>}</div>;
          })}
        </div>
      ))}
      {there.map((one) => {
        const name = nameOf(world, one.by);
        const boxes = (one.board!.picked ?? []).flatMap((id) => {
          // What others say they hold is their word: a name that every object has would be taken for a cell.
          const cell = id in {} ? null : at.getCellById(id);
          return cell ? [{ id, ...at.localToGraph(cell.isNode() ? cell.getBBox() : at.getCellsBBox([cell])!) }] : [];
        });
        const spot = one.board!.at && at.localToGraph({ x: one.board!.at[0], y: one.board!.at[1] });
        return (
          <div key={one.line} className="ink-seen" style={{ '--hue': hueOf(one.by, library.people) } as React.CSSProperties}>
            {boxes.map(({ id, x, y, width, height }, index) => (
              <div key={id} className="ink-seen-box" style={{ translate: `${x}px ${y}px`, width, height }}>{index === 0 && <span className="ink-seen-name">{name}</span>}</div>
            ))}
            {spot && (
              <div className="ink-seen-pointer" style={{ translate: `${spot.x}px ${spot.y}px` }}>
                <svg viewBox="0 0 12 16" width="12" height="16" aria-hidden="true"><path d="M0 0l12 11H5.5L2 16z" /></svg>
                <span className="ink-seen-name">{name}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
