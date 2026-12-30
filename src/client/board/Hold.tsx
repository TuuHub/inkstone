// Several things held at once are sized and turned as one: by the corners as a
// picture is, by the sides one way alone, and by the point under it about its middle.

import type { Graph } from '@antv/x6';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { scaled, turned } from '#widgets/board-shape.ts';
import type { Area, Item, Node } from '#widgets/board.ts';
import { gesture } from './live.ts';
import { hear } from './pointer.ts';
import type { Signal } from './Seen.tsx';

/** Where on the frame each lies, of 1. */
const HOLDS: [x: number, y: number][] = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
/** No smaller than this, or it could not be taken hold of again. */
const LEAST = 4;

/** `items`: what is held, as it is now. `onChange`: called with what they are to be, again and again while one drag of the name `run` lasts. */
export function Hold({ graph, view, ids, items, onChange, onDone }: { graph: Graph; view: Signal; ids: string[]; items: () => Item[]; onChange: (items: Item[], run: string) => void; onDone: () => void }) {
  React.useSyncExternalStore(view.subscribe, view.version);
  /** The handle that a drag has hold of, while one does. Another finger or pen begins nothing then. */
  const dragging = React.useRef<Element | null>(null);
  /** Drops the drag and what it was still to draw: there is nothing to draw it on once this is gone. */
  const drop = React.useRef(() => {});
  React.useEffect(() => () => drop.current(), []);
  const cells = ids.flatMap((id) => { const cell = graph.getCellById(id); return cell?.isNode() ? [cell] : []; });
  const box = cells.length > 1 ? graph.getCellsBBox(cells) : null;
  if (!box) return null;
  const { x, y, width, height } = graph.localToGraph(box);
  const [group, ...others] = cells.map((cell) => cell.getData<Node>().group);
  const isOne = group !== undefined && others.every((other) => other === group);

  const press = (event: React.PointerEvent, does: (from: Area, dx: number, dy: number, how: PointerEvent, items: Item[]) => Item[]) => {
    if (event.button !== 0 || dragging.current?.isConnected) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const { pointerId } = event;
    handle.setPointerCapture(pointerId);
    dragging.current = handle;
    const from: Area = { x: box.x, y: box.y, w: Math.max(1, box.width), h: Math.max(1, box.height) };
    const was = items();
    const over = gesture(was);
    const begun = graph.clientToLocal(event.clientX, event.clientY);
    const run = `hold ${event.timeStamp}`;
    let [frame, last]: [number, PointerEvent | null] = [0, null];
    const draw = () => {
      frame = 0;
      if (!last) return;
      const how = last;
      // Drawn once: let go of, it does not do again what was taken back meanwhile.
      last = null;
      const now = graph.clientToLocal(how.clientX, how.clientY);
      onChange(over(does(from, now.x - begun.x, now.y - begun.y, how, was), items()), run);
    };
    // Many things take a while to be drawn anew: once for each time that is shown.
    const move = (next: PointerEvent) => { last = next; frame ||= requestAnimationFrame(draw); };
    const stop = hear(handle, pointerId, move, () => {
      drop.current();
      draw();
      onDone();
    });
    drop.current = () => {
      dragging.current = null;
      cancelAnimationFrame(frame);
      stop();
    };
  };
  /** With Alt about the middle, and with Shift a corner goes where the pointer goes. */
  const size = (hx: number, hy: number) => (from: Area, dx: number, dy: number, how: PointerEvent, all: Item[]) => {
    const [ax, ay] = [hx * 2 - 1, hy * 2 - 1];
    const twice = how.altKey ? 2 : 1;
    let [w, h] = [Math.max(LEAST, from.w + dx * ax * twice), Math.max(LEAST, from.h + dy * ay * twice)];
    if (ax && ay && !how.shiftKey) { const by = Math.max(w / from.w, h / from.h); [w, h] = [from.w * by, from.h * by]; }
    const still = (at: number, long: number, now: number, side: number) => (how.altKey || !side ? at + (long - now) / 2 : side < 0 ? at + long - now : at);
    return scaled(all, from, { x: still(from.x, from.w, w, ax), y: still(from.y, from.h, h, ay), w, h });
  };
  const turn = (from: Area, dx: number, dy: number, how: PointerEvent, all: Item[]) => {
    const middle: [number, number] = [from.x + from.w / 2, from.y + from.h / 2];
    // From where the point hangs, under the middle: the bar of what is held is over it.
    const far = from.h / 2 + 24 / graph.zoom();
    const degrees = (Math.atan2(-dx, far + dy) * 180) / Math.PI;
    return turned(all, middle, how.shiftKey ? Math.round(degrees / 15) * 15 : Math.round(degrees));
  };
  return (
    <div className="ink-hold" data-one={isOne || undefined} role="group" aria-label={t('Selection')} style={{ translate: `${x}px ${y}px`, width, height }}>
      <i data-turn onPointerDown={(event) => press(event, turn)} />
      {HOLDS.map(([hx, hy]) => <i key={`${hx} ${hy}`} data-at={`${hx} ${hy}`} style={{ left: `${hx * 100}%`, top: `${hy * 100}%`, cursor: hx === 0.5 ? 'ns-resize' : hy === 0.5 ? 'ew-resize' : hx === hy ? 'nwse-resize' : 'nesw-resize' }} onPointerDown={(event) => press(event, size(hx, hy))} />)}
    </div>
  );
}
