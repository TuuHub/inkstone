// The points an outline goes through, to be taken hold of: moved, made round or a
// corner, put in and taken out, and what the line is drawn towards on both sides.

import type { Graph } from '@antv/x6';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { cornered, handleMoved, outlineThrough, pointAdded, pointMoved, strokesOf, type Point, type Stroke } from '#widgets/board-shape.ts';
import type { Node } from '#widgets/board.ts';
import type { Signal } from './Seen.tsx';

/** Which point is held: of which line of the outline, and the how-manieth of it. */
export type Held = [stroke: number, index: number];

const TWICE_MS = 400;

export function Anchors({ graph, view, item, held, onHeld, onChange, onDone }: {
  graph: Graph;
  view: Signal;
  item: () => Node | null;
  held: Held | null;
  onHeld: (held: Held | null) => void;
  onChange: (strokes: Stroke[], run: string) => void;
  onDone: () => void;
}) {
  React.useSyncExternalStore(view.subscribe, view.version);
  /** What was pressed last: while a drag is on, the browser tells of no second press. */
  const pressed = React.useRef({ at: '', when: 0 });
  /** What a drag has hold of, while one does. Another finger or pen begins nothing then. */
  const dragging = React.useRef<Element | null>(null);
  const busy = () => dragging.current?.isConnected === true;
  const now = item();
  if (!now) return null;
  const strokes = strokesOf(now);
  const spot = ([x, y]: Point) => { const at = graph.localToGraph(x, y); return [at.x, at.y] as Point; };
  /** As it is drawn, in the points of the stage. */
  const shown = outlineThrough(strokes.map(({ points, closed }) => ({ closed, points: points.map(({ at, into, out }) => ({ at: spot(at), ...(into ? { into: spot(into) } : {}), ...(out ? { out: spot(out) } : {}) })) })));

  const drag = (event: React.PointerEvent, from: Stroke[], does: (strokes: Stroke[], to: Point, how: PointerEvent) => Stroke[]) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const area = event.currentTarget.closest('svg')!;
    const { pointerId } = event;
    area.setPointerCapture(pointerId);
    dragging.current = area;
    const run = `bend ${event.timeStamp}`;
    const begun = [event.clientX, event.clientY];
    let far = false;
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      // A press alone moves nothing.
      far ||= Math.hypot(next.clientX - begun[0]!, next.clientY - begun[1]!) > 2;
      if (!far) return;
      const { x, y } = graph.clientToLocal(next.clientX, next.clientY);
      onChange(does(from, [x, y], next), run);
    };
    const stop = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      dragging.current = null;
      area.removeEventListener('pointermove', move);
      area.removeEventListener('pointerup', stop);
      area.removeEventListener('pointercancel', stop);
      onDone();
    };
    area.addEventListener('pointermove', move);
    area.addEventListener('pointerup', stop);
    area.addEventListener('pointercancel', stop);
  };
  const local = (event: React.MouseEvent): Point => { const { x, y } = graph.clientToLocal(event.clientX, event.clientY); return [x, y]; };
  const [stroke, index] = held ?? [-1, -1];
  const chosen = strokes[stroke]?.points[index];
  return (
    <svg className="ink-anchors" role="group" aria-label={t('Points')}>
      {shown && (
        <path
          d={shown.d} transform={`translate(${shown.x} ${shown.y})`}
          onPointerDown={(event) => {
            if (event.button !== 0 || busy()) return;
            const more = pointAdded(strokes, local(event));
            onHeld([more.stroke, more.index]);
            onChange(more.strokes, `point ${event.timeStamp}`);
            drag(event, more.strokes, (all, to) => pointMoved(all, more.stroke, more.index, to));
          }}
        />
      )}
      {chosen && (['into', 'out'] as const).map((side) => {
        const [from, to] = [spot(chosen.at), chosen[side] && spot(chosen[side])];
        return to && (
          <React.Fragment key={side}>
            <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
            <circle cx={to[0]} cy={to[1]} r="4" data-side={side} onPointerDown={(event) => { if (!busy()) drag(event, strokes, (all, next, how) => handleMoved(all, stroke, index, side, next, how.altKey)); }} />
          </React.Fragment>
        );
      })}
      {strokes.flatMap(({ points }, line) => points.map(({ at }, one) => {
        const [x, y] = spot(at);
        return (
          <rect
            key={`${line} ${one}`} x={x - 4} y={y - 4} width="8" height="8" data-held={line === stroke && one === index || undefined}
            onPointerDown={(event) => {
              if (event.button !== 0 || busy()) return;
              const twice = pressed.current.at === `${line} ${one}` && event.timeStamp - pressed.current.when < TWICE_MS;
              pressed.current = { at: twice ? '' : `${line} ${one}`, when: event.timeStamp };
              onHeld([line, one]);
              // The graph below hears nothing of it.
              if (twice) { event.stopPropagation(); onChange(cornered(strokes, line, one), `corner ${event.timeStamp}`); onDone(); } else drag(event, strokes, (all, to) => pointMoved(all, line, one, to));
            }}
          />
        );
      }))}
    </svg>
  );
}
