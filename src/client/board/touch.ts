// Fingers on the canvas. One on the ground moves the board, two come nearer and
// go farther, and nothing that is on it is taken along by either. One finger on
// a thing is a hand on it, which the graph itself knows what to do with.

import type { Edge, Graph, Node } from '@antv/x6';

/** What a finger takes hold of. Anywhere else is the ground. */
const HELD = '.x6-cell, .x6-cell-tool, .x6-widget-transform';

/** Where everything stands, to be put back there. */
function standing(graph: Graph): () => void {
  const nodes = graph.getNodes().map((node: Node) => [node, node.getPosition(), node.getSize()] as const);
  const edges = graph.getEdges().map((edge: Edge) => [edge, edge.getSource(), edge.getTarget()] as const);
  return () => {
    for (const [node, { x, y }, { width, height }] of nodes) {
      const [at, size] = [node.getPosition(), node.getSize()];
      if (size.width !== width || size.height !== height) node.resize(width, height);
      if (at.x !== x || at.y !== y) node.setPosition(x, y);
    }
    for (const [edge, source, target] of edges) {
      if (JSON.stringify(edge.getSource()) !== JSON.stringify(source)) edge.setSource(source as never);
      if (JSON.stringify(edge.getTarget()) !== JSON.stringify(target)) edge.setTarget(target as never);
    }
  };
}

/** `range`: how far out and how near it can be looked at. Gives what takes it down again. */
export function keepFingers(stage: HTMLElement, graph: Graph, [farthest, closest]: readonly [number, number]): () => void {
  /** What the fingers that are down do. `spent`: nothing more, until all are up. */
  let doing: 'nothing' | 'pan' | 'hold' | 'pinch' | 'spent' = 'nothing';
  let back: (() => void) | null = null;
  let last = { x: 0, y: 0 };
  /** Where two fingers began: how far apart, how near the board was, and which point of it lay between them. */
  let from = { apart: 1, zoom: 1, x: 0, y: 0 };

  const between = ({ touches }: TouchEvent) => {
    const [one, two] = [touches[0]!, touches[1]!];
    const box = stage.getBoundingClientRect();
    return { x: (one.clientX + two.clientX) / 2 - box.left, y: (one.clientY + two.clientY) / 2 - box.top, apart: Math.max(1, Math.hypot(one.clientX - two.clientX, one.clientY - two.clientY)) };
  };
  const start = (event: TouchEvent) => {
    if ((event.target as Element).closest('textarea')) return;
    const [finger] = event.touches;
    if (event.touches.length === 1) {
      back = null;
      last = { x: finger!.clientX, y: finger!.clientY };
      if (!(event.target as Element).closest(HELD)) { doing = 'pan'; event.stopPropagation(); return; }
      doing = 'hold';
      back = standing(graph);
      return;
    }
    event.stopPropagation();
    // What the first finger had begun to move goes back.
    back?.();
    doing = 'pinch';
    const { x, y, apart } = between(event);
    from = { apart, zoom: graph.zoom(), ...graph.graphToLocal(x, y) };
  };
  const move = (event: TouchEvent) => {
    if (doing === 'hold' || doing === 'nothing') return;
    event.stopPropagation();
    const [finger] = event.touches;
    if (doing === 'pan' && finger) {
      graph.translateBy(finger.clientX - last.x, finger.clientY - last.y);
      last = { x: finger.clientX, y: finger.clientY };
    } else if (doing === 'pinch' && event.touches.length > 1) {
      const { x, y, apart } = between(event);
      const s = Math.min(closest, Math.max(farthest, (from.zoom * apart) / from.apart));
      graph.zoomTo(s);
      graph.translate(x - from.x * s, y - from.y * s);
    }
  };
  const end = (event: TouchEvent) => {
    if (doing === 'pinch' && event.touches.length < 2) doing = 'spent';
    if (event.touches.length) return;
    // The graph takes the end of the second finger for the end of what the first did, where that one was.
    if (doing === 'spent' && back) window.setTimeout(back);
    doing = 'nothing';
  };
  const events = [['touchstart', start], ['touchmove', move], ['touchend', end], ['touchcancel', end]] as const;
  for (const [name, heard] of events) stage.addEventListener(name, heard, { capture: true, passive: true });
  return () => { for (const [name, heard] of events) stage.removeEventListener(name, heard, { capture: true }); };
}
