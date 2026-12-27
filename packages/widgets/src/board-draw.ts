// How a board is drawn, by AntV X6. One drawing for both: the page a reader is
// given and the canvas it is changed on, so that neither can look unlike the other.

import { Graph, Shape, type Cell, type Edge, type EdgeMetadata, type Node as CellNode, type NodeMetadata } from '@antv/x6';

import { SIDES, SIZES, type End, type Item, type Line, type Node, type Side, type Tone } from './board.ts';

const SIZE = 14;
const LEADING = 20;
const PAD = 12;

/** Which of the interface's own colours each tone is. */
const HUES: Record<Tone, string> = { gray: 'var(--ink-3)', blue: 'var(--blue)', green: 'var(--green)', yellow: 'var(--yellow)', orange: 'var(--orange)', red: 'var(--red)' };
const mixed = (share: number) => `color-mix(in oklab, var(--hue) ${share}%, var(--raise))`;

/**
 * Every colour, corner and letter is one of the interface's (packages/ui/src/tokens.css),
 * so that a board looks like what it stands in, on light paper and on dark.
 */
export const BOARD_CSS = [
  ...Object.entries(HUES).map(([tone, hue]) => `.tone-${tone}{--hue:${hue}}`),
  '.inkboard{font-family:var(--sans)}',
  '.inkboard .ink-body{fill:var(--raise);stroke:var(--line-2);stroke-width:1}',
  `.inkboard .ink-body:not(.tone-none){fill:${mixed(12)};stroke:${mixed(45)}}`,
  '.inkboard .ink-words{fill:var(--ink);font-family:var(--sans);font-weight:450}',
  '.inkboard .ink-body.ink-text,.inkboard .ink-body.ink-html{fill:transparent;stroke:transparent}',
  '.inkboard .ink-body.ink-frame{fill:var(--hover);stroke:var(--line-2)}',
  '.inkboard .ink-frame~.ink-words{fill:var(--ink-2);font-weight:var(--weight-strong)}',
  `.inkboard .ink-body.ink-note{fill:${mixed(24)};stroke:none}`,
  '.inkboard .ink-line{fill:none;stroke:var(--ink-3);stroke-width:1.25}',
  '.inkboard .ink-line:not(.tone-none){stroke:var(--hue)}',
  '.inkboard marker path{fill:context-stroke;stroke:context-stroke}',
  '.inkboard .ink-label-ground{fill:var(--page)}',
  // Where a line is drawn from. Only the canvas shows them.
  '.inkboard .ink-port{fill:var(--raise);stroke:var(--accent);stroke-width:1;opacity:0}',
  '.inkboard .ink-html{width:100%;height:100%;box-sizing:border-box;overflow:hidden;border:var(--hair) solid var(--line-2);border-radius:var(--radius-m);background:var(--raise)}',
  '.inkboard .ink-html>iframe{display:block;width:100%;height:100%;border:0}',
].join('\n');

// --- Words ----------------------------------------------------------------------------------------

let pen: CanvasRenderingContext2D | null = null;
const wide = (text: string) => {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = `450 ${SIZE}px ${getComputedStyle(document.documentElement).getPropertyValue('--sans')}`;
  return pen.measureText(text).width;
};
// Where a line may be broken: after a space, and around any character of Chinese or Japanese.
const WORDS = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uff60]|[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uff60]+\s*|\s+/gu;

/** The words as the lines they are written in, measured, so that none runs out of its box. */
export function lines(text: string, room: number): string[] {
  return text.split('\n').flatMap((said) => {
    const out = [''];
    for (const word of said.match(WORDS) ?? []) {
      if (wide((out.at(-1)! + word).trimEnd()) <= room) out[out.length - 1] += word;
      // A word longer than a line is cut where the line ends.
      else if (wide(word.trimEnd()) > room) for (const letter of word) { if (out.at(-1) && wide(out.at(-1)! + letter) > room) out.push(letter); else out[out.length - 1] += letter; }
      else out.push(word);
    }
    return out.map((line) => line.trimEnd());
  });
}

/** How much of the width of each shape words may take. */
const ROOM: Partial<Record<Node['kind'], number>> = { ellipse: 0.8, diamond: 0.76 };
/** The words of a thing as written in it, and how tall it has to be for all of them. */
function fitted(item: Node): { text: string; height: number } {
  if (!item.text || item.kind === 'html') return { text: '', height: item.h };
  const wrapped = lines(item.text, Math.max(20, item.w * (ROOM[item.kind] ?? 1) - PAD * 2));
  const need = wrapped.length * LEADING + (item.kind === 'text' ? 4 : 16);
  return { text: wrapped.join('\n'), height: item.kind === 'frame' ? item.h : Math.max(item.h, Math.ceil(need / (ROOM[item.kind] ?? 1))) };
}

// --- Things ---------------------------------------------------------------------------------------

const SHAPE: Partial<Record<Node['kind'], string>> = { ellipse: 'ellipse', diamond: 'polygon', frame: 'ink-frame', html: 'ink-html' };

function looks(item: Node, text: string): NonNullable<NodeMetadata['attrs']> {
  const tone = `tone-${item.tone ?? (item.kind === 'note' ? 'yellow' : 'none')}`;
  const body = { class: `ink-body ink-${item.kind} ${tone}`, ...(item.kind === 'box' || item.kind === 'frame' ? { rx: 12, ry: 12 } : item.kind === 'note' ? { rx: 4, ry: 4 } : {}), ...(item.kind === 'diamond' ? { refPoints: '0,10 10,0 20,10 10,20' } : {}) };
  const label = { text, class: `ink-words ${tone}`, fontSize: SIZE, lineHeight: LEADING, ...(item.kind === 'frame' ? { refX: PAD, refY: 10, textAnchor: 'start', textVerticalAnchor: 'top' } : {}) };
  return { body, label };
}

/** A thing as X6 takes it. `z`: its place in the list, which is what lies on what. */
export function nodeOf(item: Node, z: number): NodeMetadata {
  const { text, height } = fitted(item);
  return {
    id: item.id, shape: SHAPE[item.kind] ?? 'rect', x: item.x, y: item.y, width: item.w, height,
    // What frames other things lies under all of them.
    zIndex: item.kind === 'frame' ? z - 10_000 : z,
    data: { ...item },
    attrs: item.kind === 'html' ? { body: { class: 'ink-body ink-html' } } : looks(item, text),
    ports: {
      groups: Object.fromEntries(SIDES.map((side) => [side, { position: side, attrs: { circle: { r: 4.5, magnet: true, class: 'ink-port' } } }])),
      items: SIDES.map((side) => ({ id: side, group: side })),
    },
  };
}

const terminal = (end: End, side?: Side) => (typeof end !== 'string' ? { x: end[0], y: end[1] } : side ? { cell: end, port: side } : { cell: end, anchor: 'center', connectionPoint: 'boundary' });

function lineLooks(item: Line) {
  const tone = `tone-${item.tone ?? 'none'}`;
  return {
    attrs: { line: { class: `ink-line ${tone}`, targetMarker: item.head === false ? null : { name: 'classic', size: 8 }, strokeDasharray: null } },
    labels: item.text ? [{ attrs: { label: { text: item.text, class: `ink-words tone-none`, fontSize: 12 }, body: { class: 'ink-label-ground' } } }] : [],
  };
}

export function edgeOf(item: Line, z: number): EdgeMetadata {
  const between = typeof item.from === 'string' && typeof item.to === 'string';
  return {
    // Under the things, so that where they are taken hold of stays free; over what frames them.
    id: item.id, shape: 'edge', zIndex: z - 5000, data: { ...item },
    source: terminal(item.from, item.fromSide), target: terminal(item.to, item.toSide),
    // Between two things it goes in right angles, around them. From or to a point it is straight.
    // What frames things is not in the way of the lines between them.
    ...(between ? { router: { name: 'manhattan', args: { padding: 16, excludeShapes: ['ink-frame'] } }, connector: { name: 'rounded', args: { radius: 8 } } } : {}),
    ...lineLooks(item),
  };
}

/** Draws again what was changed of it. */
export function redraw(cell: Cell, item: Item): void {
  cell.setData({ ...item }, { overwrite: true });
  if (item.kind === 'line') {
    const { attrs, labels } = lineLooks(item);
    (cell as Edge).setAttrs(attrs);
    (cell as Edge).setLabels(labels);
    return;
  }
  const node = cell as CellNode;
  const { text, height } = fitted(item);
  if (item.kind !== 'html') node.setAttrs(looks(item, text));
  const size = node.getSize();
  if (size.height !== height || size.width !== item.w) node.resize(item.w, height);
}

/** What a cell is now, as a thing of the list. */
export function itemOf(cell: Cell): Item {
  const said = cell.getData<Item>();
  if (cell.isEdge()) {
    const end = (at: ReturnType<Edge['getSource']>): End => ('cell' in at ? String(at.cell) : [Math.round((at as { x: number }).x), Math.round((at as { y: number }).y)]);
    const side = (key: 'fromSide' | 'toSide', at: ReturnType<Edge['getSource']>) => ('port' in at && at.port ? { [key]: at.port as Side } : {});
    const { fromSide: _from, toSide: _to, ...rest } = said as Line;
    return { ...rest, from: end(cell.getSource()), to: end(cell.getTarget()), ...side('fromSide', cell.getSource()), ...side('toSide', cell.getTarget()) };
  }
  const node = cell as CellNode;
  const [{ x, y }, { width, height }] = [node.getPosition(), node.getSize()];
  return { ...said as Node, x: Math.round(x), y: Math.round(y), w: Math.round(width), h: Math.round(height) };
}

/** Everything on the graph, the lowest first. */
export const itemsOf = (graph: Graph): Item[] => graph.getCells().toSorted((a, b) => (a.getZIndex() ?? 0) - (b.getZIndex() ?? 0)).map(itemOf);

/** Puts a list of things on the graph. */
export function draw(graph: Graph, items: Item[]): void {
  const cells = items.map((item, z) => (item.kind === 'line' ? graph.createEdge(edgeOf(item, z)) : graph.createNode(nodeOf(item, z))));
  graph.resetCells(cells);
}

let filled: ((box: HTMLElement, item: Node) => void) | null = null;
/** Makes the two shapes X6 does not come with. `fill`: puts into the box of an html thing what runs there. */
export function shapes(fill: (box: HTMLElement, item: Node) => void): void {
  const first = !filled;
  filled = fill;
  if (!first) return;
  Graph.registerNode('ink-frame', { inherit: 'rect' }, true);
  Shape.HTML.register({
    shape: 'ink-html', effect: ['data'],
    html(cell) {
      const box = document.createElement('div');
      box.className = 'ink-html';
      filled!(box, cell.getData<Node>());
      return box;
    },
  });
}

/** Around all of the things: where they are, and how far they reach. */
export function around(items: Item[]): { x: number; y: number; width: number; height: number } {
  const at = items.flatMap((item) => (item.kind === 'line'
    ? [item.from, item.to].filter((end): end is [number, number] => typeof end !== 'string')
    : [[item.x, item.y], [item.x + item.w, item.y + fitted(item).height]] as [number, number][]));
  if (!at.length) return { x: 0, y: 0, width: SIZES.frame[0], height: SIZES.frame[1] / 2 };
  const [xs, ys] = [at.map(([x]) => x), at.map(([, y]) => y)];
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}
