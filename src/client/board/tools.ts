// What is drawn with the pointer rather than taken from the shelf: a box, an
// oval, a line, words, or a line of the hand's own.

import type { Graph } from '@antv/x6';

import { boardFrom, OUTLINE, type Item, type Node } from '#widgets/board.ts';

export const TOOLS = ['select', 'box', 'oval', 'line', 'pencil', 'text'] as const;
export type Tool = (typeof TOOLS)[number];
/** The key of each, as other places for drawing have them. */
export const TOOL_KEYS: Record<string, Tool> = { v: 'select', r: 'box', o: 'oval', l: 'line', p: 'pencil', t: 'text' };

type Point = [number, number];
/** Nearer than this on the screen, a press is a press and no drag. */
const SLOP = 4;
const round = (value: number) => Math.round(value * 10) / 10;

/** Of points along a line of the hand those that it cannot do without: the others lie within `near` of what is between them (Ramer, Douglas and Peucker). */
export function thinned(points: readonly Point[], near: number): Point[] {
  if (points.length < 3) return [...points];
  const [[ax, ay], [bx, by]] = [points[0]!, points.at(-1)!];
  const long = (bx - ax) ** 2 + (by - ay) ** 2;
  // From what is between the two ends, and not from where the line would go on past them.
  const off = ([x, y]: Point) => {
    const along = long ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long)) : 0;
    return Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay));
  };
  let [far, most] = [0, 0];
  for (let at = 1; at < points.length - 1; at += 1) if (off(points[at]!) > most) [far, most] = [at, off(points[at]!)];
  return most <= near ? [points[0]!, points.at(-1)!] : [...thinned(points.slice(0, far + 1), near).slice(0, -1), ...thinned(points.slice(far), near)];
}
/** A round line through these points (Catmull and Rom), from the corner of what it takes up. */
export function outlineOf(points: readonly Point[]): Pick<Node, 'x' | 'y' | 'w' | 'h'> & { d: string } {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const at = (index: number): Point => { const [px, py] = points[Math.max(0, Math.min(points.length - 1, index))]!; return [px - x, py - y]; };
  let d = `M${at(0).map(round).join(' ')}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const [a, b, c, e] = [at(index - 1), at(index), at(index + 1), at(index + 2)];
    d += `C${[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, ...c].map(round).join(' ')}`;
  }
  return { x: round(x), y: round(y), w: Math.max(1, round(Math.max(...xs) - x)), h: Math.max(1, round(Math.max(...ys) - y)), d };
}

/** The outline of a line of the hand as a board takes it (`OUTLINE`, board.ts): a very long one keeps fewer of its points. */
export function strokeOf(points: readonly Point[], near: number): ReturnType<typeof outlineOf> {
  for (let by = near; ; by *= 1.5) {
    const outline = outlineOf(thinned(points, by));
    if (outline.d.length <= OUTLINE) return outline;
  }
}

/** Whether a board holds things of all these kinds at once, as its reader counts them: it would not read one that holds more. */
export function holds(kinds: readonly string[]): boolean {
  const items = kinds.map((kind, at) => ({ id: `${at}`, x: 0, y: 0, ...(kind === 'html' ? { kind, code: '.' } : { kind: 'box' }) }));
  try { boardFrom(JSON.stringify({ board: 1, items })); return true; } catch { return false; }
}

/** What is drawn, and is to be put on the board. A `text` is to be written in. */
export type Made = Partial<Item> & { kind: string };

/** `tool`: which is in hand. `made`: called with what was drawn. Gives what takes it down again. */
export function keepTools(stage: HTMLElement, graph: Graph, tool: () => Tool, made: (one: Made) => void): () => void {
  /** What is being drawn. `drop`: it ends, and nothing is put down. */
  let stroke: { finger: boolean; drop: () => void } | null = null;
  const down = (event: PointerEvent) => {
    // A second finger ends what the first was drawing, and the two move the board (touch.ts).
    if (stroke?.finger && event.pointerType === 'touch' && !event.isPrimary) stroke.drop();
    const now = tool();
    if (now === 'select' || event.button !== 0 || !event.isPrimary || (event.target as Element).closest('textarea')) return;
    event.preventDefault();
    event.stopPropagation();
    // The keys go to the canvas again, from a field or a button that may be gone in a moment.
    stage.focus({ preventScroll: true });
    stage.setPointerCapture(event.pointerId);
    const at = (one: PointerEvent): Point => { const { x, y } = graph.clientToLocal(one.clientX, one.clientY); return [x, y]; };
    const over = (one: PointerEvent) => { const { x, y } = graph.clientToLocal(one.clientX, one.clientY); return graph.getNodesFromPoint(x, y).findLast((node) => node.getData<Node>().kind !== 'frame')?.id; };
    const from = at(event);
    const begun = over(event);
    const points = [from];
    const trace = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    trace.classList.add('ink-trace');
    const line = document.createElementNS(trace.namespaceURI, 'path') as SVGPathElement;
    trace.append(line);
    stage.append(trace);
    let far = false;
    /** The box between two corners: with Shift as high as it is wide, with Alt about where it began. */
    const between = (one: PointerEvent) => {
      const [x, y] = at(one);
      let [w, h] = [x - from[0], y - from[1]];
      if (one.shiftKey) { const most = Math.max(Math.abs(w), Math.abs(h)); [w, h] = [Math.sign(w || 1) * most, Math.sign(h || 1) * most]; }
      const start: Point = one.altKey ? [from[0] - w, from[1] - h] : from;
      if (one.altKey) { w *= 2; h *= 2; }
      return { x: Math.round(Math.min(start[0], start[0] + w)), y: Math.round(Math.min(start[1], start[1] + h)), w: Math.max(1, Math.round(Math.abs(w))), h: Math.max(1, Math.round(Math.abs(h))) };
    };
    /** The end of a line: with Shift by steps of 45 degrees. */
    const end = (one: PointerEvent): Point => {
      const [x, y] = at(one);
      if (!one.shiftKey) return [Math.round(x), Math.round(y)];
      const [long, turn] = [Math.hypot(x - from[0], y - from[1]), Math.round(Math.atan2(y - from[1], x - from[0]) / (Math.PI / 4)) * (Math.PI / 4)];
      return [Math.round(from[0] + Math.cos(turn) * long), Math.round(from[1] + Math.sin(turn) * long)];
    };
    const move = (one: PointerEvent) => {
      // A second finger or another pen draws nothing and ends nothing.
      if (one.pointerId !== event.pointerId) return;
      one.stopPropagation();
      far ||= Math.hypot(one.clientX - event.clientX, one.clientY - event.clientY) > SLOP;
      // All that the pointer went over since the last time, and not only where it is.
      if (now === 'pencil') { const all = one.getCoalescedEvents?.() ?? []; points.push(...(all.length ? all : [one]).map(at)); }
      const s = graph.zoom();
      const seen = ([x, y]: Point) => { const spot = graph.localToGraph(x, y); return `${spot.x} ${spot.y}`; };
      if (now === 'pencil') line.setAttribute('d', `M${points.map(seen).join('L')}`);
      else if (now === 'line') line.setAttribute('d', `M${seen(from)}L${seen(end(one))}`);
      else {
        const { x, y, w, h } = between(one);
        const spot = graph.localToGraph(x, y);
        const [wide, high] = [w * s, h * s];
        line.setAttribute('d', now === 'oval' ? `M${spot.x} ${spot.y + high / 2}a${wide / 2} ${high / 2} 0 1 0 ${wide} 0a${wide / 2} ${high / 2} 0 1 0 ${-wide} 0` : `M${spot.x} ${spot.y}h${wide}v${high}h${-wide}Z`);
      }
    };
    const drop = () => {
      stroke = null;
      stage.removeEventListener('pointermove', move, true);
      stage.removeEventListener('pointerup', stop, true);
      stage.removeEventListener('pointercancel', stop, true);
      trace.remove();
    };
    const stop = (one: PointerEvent) => {
      if (one.pointerId !== event.pointerId) return;
      drop();
      if (one.type === 'pointercancel') return;
      one.stopPropagation();
      if (now === 'pencil') {
        if (far) { const { d, ...box } = strokeOf(points, 0.8 / graph.zoom()); made({ kind: 'path', ...box, d, view: [box.w, box.h] } as Made); }
      } else if (now === 'line') {
        const reached = over(one);
        if (far) made({ kind: 'line', from: begun ?? [Math.round(from[0]), Math.round(from[1])], to: reached && reached !== begun ? reached : end(one) } as Made);
      } else if (now === 'text') made({ kind: 'text', ...(far ? between(one) : { x: Math.round(from[0]), y: Math.round(from[1]) - 12 }) } as Made);
      else made({ kind: now, ...(far ? between(one) : { x: Math.round(from[0]) - 60, y: Math.round(from[1]) - 40, w: 120, h: 80 }) } as Made);
    };
    stroke = { finger: event.pointerType === 'touch', drop };
    stage.addEventListener('pointermove', move, true);
    stage.addEventListener('pointerup', stop, true);
    stage.addEventListener('pointercancel', stop, true);
  };
  // The graph hears the mouse and the finger as well as the pointer. A finger has no button.
  const quiet = (event: MouseEvent) => { if (tool() !== 'select' && (event.type === 'touchstart' || event.button === 0) && !(event.target as Element).closest('textarea')) event.stopPropagation(); };
  stage.addEventListener('pointerdown', down, true);
  for (const name of ['mousedown', 'touchstart'] as const) stage.addEventListener(name, quiet as EventListener, true);
  return () => {
    // What was begun on this graph is not finished on another.
    stroke?.drop();
    stage.removeEventListener('pointerdown', down, true);
    for (const name of ['mousedown', 'touchstart'] as const) stage.removeEventListener(name, quiet as EventListener, true);
  };
}
