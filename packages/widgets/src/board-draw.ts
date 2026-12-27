// How a board is drawn, by AntV X6. One drawing for both: the page a reader is
// given and the canvas it is changed on, so that neither can look unlike the other.

import { Graph, routerPresets, Shape, type Cell, type Edge, type EdgeMetadata, type EdgeView, type Node as CellNode, type NodeMetadata } from '@antv/x6';

import { CHARTS_CSS } from './board-kinds/charts.ts';
import { CONTENT_CSS } from './board-kinds/content.ts';
import { FLOWS_CSS } from './board-kinds/flows.ts';
import { tint } from './board-kinds/kind.ts';
import { PLOT_CSS } from './board-kinds/plot.ts';
import { SHAPES_CSS } from './board-kinds/shapes.ts';
import { LOOKS_CSS } from './board-looks.ts';
import { partHtml } from './board-parts.ts';
import { holds, labelPlace, labelSize, lengthOf, wrapped, type Box, type Hold, type Holds, type Point } from './board-routes.ts';
import { MOST_WAYS, ways, waysReady } from './board-ways.ts';
import { INSET, isFree, SIDES, SIZES, type Board, type End, type Item, type Line, type Node, type Part, type Side, type Tone } from './board.ts';

export { partHtml };

// --- Looks ----------------------------------------------------------------------------------------

/** Which of the interface's own colours each tone is. */
const HUES: Record<Tone, string> = { gray: 'var(--ink-3)', blue: 'var(--blue)', green: 'var(--green)', yellow: 'var(--yellow)', orange: 'var(--orange)', red: 'var(--red)' };

const YELLOW = 'light-dark(#f5b800,var(--yellow))';

/**
 * Every colour, corner and letter is one of the interface's (packages/ui/src/tokens.css),
 * and its buttons, chips, fields, rows and switches are the interface's own (parts.css):
 * a board looks like what it stands in, on light paper and on dark.
 */
export const BOARD_CSS = [
  // `--wash`: the same where it is mixed into paper. Light paper makes the yellow of the interface brown.
  ...Object.entries(HUES).map(([tone, hue]) => `.tone-${tone}{--hue:${hue};--wash:${tone === 'yellow' ? YELLOW : 'var(--hue)'}}`),
  '.inkboard{font-family:var(--sans)}',
  // For a page of its own, which has no base of the interface under it. Weaker than any part.
  ':where(.inkboard) *{box-sizing:border-box}',
  ':where(.inkboard) :is(h2,h3,p){margin:0;font:inherit}',
  ':where(.inkboard) button{border:0;padding:0;background:none;font:inherit;color:inherit}',
  '.inkboard .ink-body{fill:transparent;stroke:none}',
  '.inkboard .ink-holder{width:100%;height:100%}',
  // What a board brings stays in its own box, whatever it says of itself, wherever it is drawn.
  '.inkboard .ink-part{display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;contain:layout paint;color:var(--ink);font:var(--font-row);text-align:start}',
  '.ink-measure{position:absolute;visibility:hidden;left:-9999px;top:0}.ink-measure .ink-part{height:auto}',
  '.inkboard .ink-part>*{flex:1 0 auto}',
  '.inkboard .ink-part>.ink-fill{width:100%;height:auto;min-height:var(--h);justify-content:center}',
  '.inkboard .ink-part>:is(.button,.chip){display:flex;align-items:center}',
  // A thing has the size it was given, whoever looks: what is in it is as large as on a desk, and not as large as a finger wants it.
  '@media (pointer:coarse){.inkboard .ink-part{--font-row:450 calc(14px*var(--type))/calc(20px*var(--type)) var(--sans);--font-note:450 max(11px,calc(12px*var(--type)))/calc(20px*var(--type)) var(--sans)}.inkboard .ink-part .chip{--h:var(--size-s)}.inkboard .ink-part .button{--h:var(--size-m)}.inkboard .ink-part :is(.segments,.field){--h:var(--size-l)}.inkboard .ink-part .switch{--thumb:14px}}',
  '.inkboard .ink-card{display:flex;flex-direction:column;justify-content:center;gap:var(--space-1);padding:var(--space-3) var(--space-4);border:var(--hair) solid var(--line-2);border-radius:var(--radius-l);background:var(--raise)}',
  `.inkboard :is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)>.ink-card{border-color:${tint(32)};background:${tint(8)}}`,
  '.inkboard .ink-part h3{font-weight:650}',
  // A card says what it is about in larger letters than what it says of it.
  '.inkboard .ink-card.ink-about{padding:var(--space-5) var(--space-6)}',
  '.inkboard .ink-about h3{font-size:calc(16px*var(--type));line-height:calc(24px*var(--type))}',
  '.inkboard .ink-about p{line-height:calc(24px*var(--type))}',
  '.inkboard .ink-part p{color:var(--ink-2)}',
  '.inkboard .ink-part .chip.ink-fill{background:var(--press);color:var(--ink)}',
  `.inkboard .ink-part:is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)>:is(.chip,.button-main).ink-fill{background:${tint(24)};color:var(--ink)}`,
  '.inkboard .ink-list{justify-content:flex-start;padding:var(--space-3) var(--space-2)}',
  '.inkboard .ink-list h3{padding:0 var(--space-2)}',
  '.inkboard .ink-list .row{cursor:inherit}',
  '.inkboard .segments>button[aria-pressed=true]{color:var(--ink)}',
  '.inkboard .ink-across{flex-direction:row;align-items:center;justify-content:space-between;gap:var(--space-3)}',
  '.inkboard .ink-across>.switch{flex:none}',
  '.inkboard .ink-stack{display:flex;flex-direction:column;justify-content:center;gap:var(--space-1)}',
  '.inkboard .ink-stack label{color:var(--ink-2);font:var(--font-note)}',
  '.inkboard .ink-stack .field{display:flex;align-items:center;min-height:var(--h);background:var(--raise);border:var(--hair) solid var(--line-2)}',
  '.inkboard .ink-callout{display:grid;grid-template-columns:auto minmax(0,1fr);align-content:center;column-gap:var(--space-3);padding:var(--space-4) var(--space-5);border:var(--hair) solid var(--line-2);border-radius:var(--radius-l);background:var(--ground)}',
  '.inkboard .ink-callout>svg{width:16px;height:16px;margin-top:calc((1lh - 16px) / 2);fill:none;stroke:var(--hue,var(--ink-3));stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}',
  `.inkboard :is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)>.ink-callout{border-color:${tint(32)};background:${tint(9)}}`,
  '.inkboard .ink-stat{align-items:flex-start;padding-block:var(--space-4)}',
  '.inkboard .ink-stat strong{font:var(--font-title);font-size:28px;line-height:36px}',
  '.inkboard .ink-person{justify-content:flex-start;padding-block:var(--space-2)}',
  '.inkboard .ink-person>i{flex:none;display:grid;place-items:center;width:var(--size-l);height:var(--size-l);border-radius:50%;background:var(--press);font-style:normal;font-weight:var(--weight-strong)}',
  `.inkboard :is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red) .ink-person>i{background:${tint(36)}}`,
  '.inkboard .ink-part .ink-text{display:flex;flex-direction:column;justify-content:center;color:var(--ink)}',
  // Lines of like length, so that no one letter is left alone on the last.
  '.inkboard .ink-part .ink-heading{display:flex;flex-direction:column;justify-content:center;font:var(--font-head);text-wrap:balance}',
  '.inkboard .ink-section{padding:var(--space-2) var(--space-3);border:var(--hair) solid var(--line-2);border-radius:var(--radius-xl);background:var(--ground);color:var(--ink-2)}',
  `.inkboard :is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)>.ink-section{border-color:${tint(26)};background:${tint(4)}}`,
  '.inkboard .ink-words{fill:var(--ink-2);font-family:var(--sans)}',
  '.inkboard .ink-line{fill:none;stroke:var(--ink-3);stroke-width:1.5;stroke-linecap:round}',
  '.inkboard .ink-line:not(.tone-none){stroke:var(--hue)}',
  '.inkboard marker path{fill:context-stroke;stroke:context-stroke}',
  '.inkboard .ink-label-ground{fill:var(--page)}',
  // Where a line is drawn from. Only the canvas shows them.
  '.inkboard .ink-port{fill:var(--raise);stroke:var(--accent);stroke-width:1;opacity:0}',
  '.inkboard .ink-html{width:100%;height:100%;overflow:hidden;border:var(--hair) solid var(--line-2);border-radius:var(--radius-l);background:var(--raise)}',
  '.inkboard .ink-html>iframe{display:block;width:100%;height:100%;border:0}',
  ...SHAPES_CSS, ...CONTENT_CSS, ...CHARTS_CSS, ...PLOT_CSS, ...FLOWS_CSS, ...LOOKS_CSS,
].join('\n');

// --- How tall -------------------------------------------------------------------------------------

/** Waits for the letters of these words, in each weight a board is written in: each is a file of its own. A thing is measured by them, and what was measured is kept. */
export const letters = (written: string): Promise<unknown> => Promise.all([
  document.fonts.load("450 14px 'Inter Variable'"),
  ...[450, 550, 650].map((weight) => document.fonts.load(`${weight} 14px 'Chinese Fitted'`, written)),
]).catch(() => undefined);

/** What was measured, as long as the same parts are drawn. */
const heights = new Map<string, number>();
/** How tall it has to be at this width for all that is in it. */
function fitted(item: Node, parts: Board['parts']): number {
  if (item.kind === 'html' || item.kind === 'frame' || isFree(item)) return item.h;
  const key = JSON.stringify([item.kind, item.w, item.text, item.fontSize, item.fontWeight, item.font, item.strokeWidth]);
  let need = heights.get(key);
  if (need === undefined) {
    const trial = document.createElement('div');
    trial.className = 'inkboard ink-measure';
    trial.style.width = `${item.w}px`;
    trial.innerHTML = partHtml(item, parts);
    document.body.append(trial);
    need = trial.offsetHeight;
    trial.remove();
    heights.set(key, need);
  }
  return Math.max(item.h, need);
}

// --- Things ---------------------------------------------------------------------------------------

/** What the board that is drawn brings, for the shapes to draw it by. */
interface Given { parts: Board['parts']; fill: (box: HTMLElement, item: Node) => void }
let given: Given | null = null;

const shapeOf = (kind: string) => (kind === 'html' ? 'ink-html' : kind === 'frame' ? 'ink-frame' : 'ink-part');

/** A thing as X6 takes it. `z`: its place in the list, which is what lies on what. */
export function nodeOf(item: Node, z: number): NodeMetadata {
  return {
    id: item.id, shape: shapeOf(item.kind), x: item.x, y: item.y, width: item.w, height: fitted(item, given?.parts), ...(item.rotate ? { angle: item.rotate } : {}),
    // What frames other things lies under all of them.
    zIndex: item.kind === 'frame' ? z - 10_000 : z,
    data: { ...item },
    attrs: { body: { class: 'ink-body' } },
    ports: {
      groups: Object.fromEntries(SIDES.map((side) => [side, { position: side, attrs: { circle: { r: 4, magnet: true, class: 'ink-port' } } }])),
      items: portsOf(item.kind),
    },
  };
}
/** On the middle of each side as it is drawn. */
const portsOf = (kind: string) => SIDES.map((side) => {
  const inset = (side === 'left' || side === 'right') && Object.hasOwn(INSET, kind) ? INSET[kind as Part]! : 0;
  return { id: side, group: side, ...(inset ? { args: { dx: side === 'left' ? inset : -inset } } : {}) };
});

/** Whether a cell can be made into this by drawing it again, or has to be made anew. */
export const sameShape = (cell: Cell, item: Item): boolean => cell.isEdge() === (item.kind === 'line') && (cell.isEdge() || shapeOf(cell.getData<Item>().kind) === shapeOf(item.kind));

// Up to the very point: a circle that marks one would else stand between the line and the box.
const terminal = (end: End, side?: Side, hold?: Hold) => {
  if (typeof end !== 'string') return { x: end[0], y: end[1] };
  if (hold) return { cell: end, anchor: { name: hold.side, args: hold.side === 'left' || hold.side === 'right' ? { dy: hold.by } : { dx: hold.by } }, connectionPoint: 'anchor' };
  return side ? { cell: end, port: side, connectionPoint: 'anchor' } : { cell: end, anchor: 'center', connectionPoint: 'boundary' };
};

function lineLooks(item: Line) {
  const tone = `tone-${item.tone ?? 'none'}`;
  return {
    attrs: { line: { class: `ink-line ${tone}`, targetMarker: item.head === false ? null : { name: 'classic', size: 8 }, strokeDasharray: item.dashed ? '6 5' : null, style: [item.stroke && `stroke:${item.stroke}`, item.strokeWidth !== undefined && `stroke-width:${item.strokeWidth}`, item.opacity !== undefined && `opacity:${item.opacity}`].filter(Boolean).join(';') || null } },
    labels: item.text ? [{ attrs: { label: { text: wrapped(item.text), class: 'ink-words', fontSize: 12, lineHeight: 15 }, body: { class: 'ink-label-ground' } } }] : [],
  };
}

/**
 * A line as X6 takes it, before it has a way of its own (`tidy`). `router`: what
 * finds one until then, or for good where libavoid gives none. X6's that goes
 * around things takes long where there are many lines, so it is not asked for
 * nothing. `held`: where its ends have to take hold (board-routes.ts).
 */
export function edgeOf(item: Line, z: number, router: 'manhattan' | 'orth' = waysReady() ? 'orth' : 'manhattan', held: Holds = {}): EdgeMetadata {
  // An end that is held leaves by its side, and not by whichever is nearest.
  const toward = { ...(held.from ? { startDirections: [held.from.side] } : {}), ...(held.to ? { endDirections: [held.to.side] } : {}) };
  const between = typeof item.from === 'string' && typeof item.to === 'string';
  return {
    // Under the things, so that where they are taken hold of stays free; over what frames them.
    id: item.id, shape: 'edge', zIndex: z - 5000, data: { ...item },
    source: terminal(item.from, item.fromSide, held.from), target: terminal(item.to, item.toSide, held.to),
    // Between two things it goes in right angles, around them. From or to a point it is straight.
    // What frames things is not in the way of the lines between them.
    ...(between ? { router: router === 'orth' ? { name: 'orth' } : { name: 'manhattan', args: { padding: 16, excludeShapes: ['ink-frame'], ...toward } }, connector: { name: 'rounded', args: { radius: 8 } } } : {}),
    ...lineLooks(item),
  };
}

const WAY = 'ink-way';
/** What was found for a line (board-ways.ts): its ends where it leaves and arrives, and the turns between. */
function alongWay(item: Line, way: readonly Point[], boxes: ReadonlyMap<string, Box>) {
  const [from, to] = [way[0]!, way.at(-1)!];
  // Whole numbers: X6 takes what is between 0 and 1 for a part of the width.
  const end = (id: string, at: Point) => ({ cell: id, anchor: { name: 'topLeft', args: { dx: Math.round(at.x - boxes.get(id)!.x), dy: Math.round(at.y - boxes.get(id)!.y) } }, connectionPoint: 'anchor' });
  return { source: end(item.from as string, from), target: end(item.to as string, to), router: { name: WAY, args: { from, to, turns: way.slice(1, -1) } } };
}

/**
 * Goes the way it was given. While a thing it joins is being moved, or sized,
 * that way is not its own any more, and it goes by right angles until there is a
 * new one.
 */
function goes(this: EdgeView, vertices: Parameters<typeof routerPresets.orth>[0], { from, to, turns }: { from: Point; to: Point; turns: Point[] }, view: EdgeView) {
  const near = (a: Point, b: Point) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;
  return near(view.sourceAnchor, from) && near(view.targetAnchor, to) ? turns : routerPresets.orth.call(this, vertices, { padding: 16 }, view);
}

/** Draws again what is now said of it: its words, its place, its size, and a line's ends. */
export function redraw(cell: Cell, item: Item): void {
  // The box of an html thing is made anew when told of a change, and what runs in it begins again. A move is no reason to.
  const was = cell.getData<Node | undefined>();
  const still = item.kind === 'html' && was?.code === (item as Node).code && was?.text === item.text && was?.tone === item.tone;
  cell.setData({ ...item }, { overwrite: true, silent: still });
  if (item.kind === 'line') {
    const edge = cell as Edge;
    const { source, target, router, connector } = edgeOf(item as Line, 0);
    edge.setSource(source as never);
    edge.setTarget(target as never);
    if (router) { edge.setRouter(router as never); edge.setConnector(connector as never); } else { edge.removeRouter(); edge.removeConnector(); }
    const { attrs, labels } = lineLooks(item as Line);
    edge.setAttrs(attrs);
    if ((item as Line).head === false) edge.removeAttrByPath('line/targetMarker');
    if (!(item as Line).dashed) edge.removeAttrByPath('line/strokeDasharray');
    edge.setLabels(labels);
    return;
  }
  const node = cell as CellNode;
  if (was && was.kind !== item.kind) node.setPropByPath('ports/items', portsOf(item.kind));
  const { x, y, w } = item as Node;
  const at = node.getPosition();
  if (Math.abs(at.x - x) >= 0.5 || Math.abs(at.y - y) >= 0.5) node.setPosition(x, y);
  if (node.getAngle() !== ((item as Node).rotate ?? 0)) node.rotate((item as Node).rotate ?? 0, { absolute: true });
  const height = fitted(item as Node, given?.parts);
  const size = node.getSize();
  if (size.height !== height || size.width !== w) node.resize(w, height);
}
/** What a cell is now, as a thing of the list. */
export function itemOf(cell: Cell): Item {
  const said = cell.getData<Item>();
  if (cell.isEdge()) {
    const end = (at: ReturnType<Edge['getSource']>): End => ('cell' in at ? String(at.cell) : [Math.round((at as { x: number }).x), Math.round((at as { y: number }).y)]);
    const { fromSide, toSide, ...rest } = said as Line;
    // One that was only held for the drawing says what was said of it, and no more.
    const side = (key: 'fromSide' | 'toSide', at: ReturnType<Edge['getSource']>) => {
      const was = key === 'fromSide' ? fromSide : toSide;
      const by = 'port' in at && at.port ? at.port as Side : 'anchor' in at && typeof at.anchor === 'object' && at.anchor.args ? was : undefined;
      return by ? { [key]: by } : {};
    };
    return { ...rest, id: cell.id, from: end(cell.getSource()), to: end(cell.getTarget()), ...side('fromSide', cell.getSource()), ...side('toSide', cell.getTarget()) };
  }
  const node = cell as CellNode;
  const [{ x, y }, { width, height }] = [node.getPosition(), node.getSize()];
  const before = said as Node;
  // Only what was moved or sized is said anew: one that grew for its words has not been given another height.
  const near = (now: number, was: number) => (Math.abs(now - was) < 0.5 ? was : Math.round(now));
  const turned = Math.round(node.getAngle()) % 360;
  const { rotate = 0, ...plain } = before;
  // The cell's own id: one that was pasted still carries the data of what it is a copy of.
  return { ...plain, ...(turned === Math.round(rotate) % 360 ? rotate ? { rotate } : {} : turned ? { rotate: turned } : {}), id: cell.id, x: near(x, before.x), y: near(y, before.y), w: near(width, before.w), h: Math.abs(height - fitted(before, given?.parts)) < 0.5 ? before.h : Math.round(height) };
}

/** Where a cell stands in the list: lines and frames are drawn lower than their place in it. */
const placeOf = (cell: Cell) => (cell.getZIndex() ?? 0) + (cell.isEdge() ? 5000 : cell.getData<Item>().kind === 'frame' ? 10_000 : 0);
/** Everything on the graph, the lowest first. */
export const itemsOf = (graph: Graph): Item[] => graph.getCells().toSorted((a, b) => placeOf(a) - placeOf(b)).map(itemOf);

/** How long the ways of a graph took to find, the last time. */
const took = new WeakMap<Graph, number>();
/** Where they take longer than this, they are found anew only once a hand has let go. */
const LIVE_MS = 40;

/** The ways of the lines of a graph (board-ways.ts). The title of a frame is in the way of them, and the rest of it is not. */
function found(graph: Graph, lines: readonly Line[], boxes: ReadonlyMap<string, Box>, held: ReadonlyMap<string, Holds>): Map<string, Point[]> {
  const titles = graph.getNodes().flatMap((node) => {
    const { kind, text } = node.getData<Node>();
    if (kind !== 'frame' || !text) return [];
    // Its middle line alone: libavoid keeps its room around that.
    const { x, y } = node.getPosition();
    // As long as it is in one line: `labelSize` is of words on a line, which are broken.
    return [{ x: x + 20, y: y + 18, w: Math.max(1, Math.ceil(lengthOf(text.split('\n')[0]!, 12, 6.5)) - 2), h: 1 }];
  });
  const before = performance.now();
  try {
    return ways(lines, boxes, titles, held);
  } catch (error) {
    // Each then goes as X6 finds.
    console.warn(error);
    return new Map();
  } finally {
    took.set(graph, performance.now() - before);
  }
}

/**
 * Sets each line on its way, so that none lies on another or runs through a
 * thing, and its words so that none lies under a thing or across a line. Again
 * after anything moved. `pulled`: what a hand has hold of this moment, which is
 * left as it is. False: it takes too long to be done while the hand moves, and
 * is to be asked again once it has let go.
 */
export function tidy(graph: Graph, pulled?: ReadonlySet<string>): boolean {
  const boxes = new Map<string, Box>(graph.getNodes().map((node) => {
    const [{ x, y }, { width: w, height: h }] = [node.getPosition(), node.getSize()];
    return [node.id, { x, y, w, h, kind: node.getData<Node>().kind }];
  }));
  const edges = graph.getEdges().toSorted((a, b) => placeOf(a) - placeOf(b));
  const lines = edges.map((edge) => itemOf(edge) as Line);
  const many = lines.length > MOST_WAYS;
  const find = waysReady() && !many;
  if (find && pulled?.size && (took.get(graph) ?? 0) > LIVE_MS) return false;
  // Also for those that are given no way.
  const held = holds(lines, boxes);
  const way = find ? found(graph, lines, boxes, held) : new Map<string, Point[]>();
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  edges.forEach((edge, at) => {
    if (pulled?.has(edge.id)) return;
    const item = lines[at]!;
    const its = way.get(item.id);
    const { source, target, router } = its ? alongWay(item, its, boxes) : edgeOf(item, 0, many ? 'orth' : 'manhattan', held.get(edge.id));
    if (!same(edge.getSource(), source)) edge.setSource(source as never);
    if (!same(edge.getTarget(), target)) edge.setTarget(target as never);
    if (router && !same(edge.getRouter(), router)) edge.setRouter(router as never);
  });
  // What frames things holds the lines between them, and their words.
  const inTheWay = [...boxes.values()].filter((box) => box.kind !== 'frame');
  if (!edges.some((edge) => edge.getData<Line>().text)) return true;
  const views = edges.map((edge) => graph.findViewByCell(edge) as EdgeView | null);
  /** Points along each line, close together: the words of one are not put where another runs. */
  const runs = edges.length > MANY ? [] : views.map((view) => {
    if (!view) return [];
    const steps = Math.max(1, Math.ceil(view.getConnectionLength() / 4));
    return Array.from({ length: steps + 1 }, (_, at) => view.getPointAtRatio(at / steps) as Point);
  });
  edges.forEach((edge, at) => {
    const item = edge.getData<Line>();
    const view = views[at];
    if (!item.text || !view) return;
    const size = labelSize(item.text);
    const others = runs.flatMap((run, other) => (other === at ? [] : run));
    const place = labelPlace((ratio) => view.getPointAtRatio(ratio) ?? { x: 0, y: 0 }, size, inTheWay, others);
    const along = view.getPointAtRatio(place.distance) ?? { x: 0, y: 0 };
    const label = lineLooks(item).labels[0]!;
    if (!same(edge.getLabelAt(0), { ...label, position: place })) edge.setLabelAt(0, { ...label, position: place });
    // The words of the next are not put on these.
    inTheWay.push({ x: along.x + (place.offset?.x ?? 0) - size[0] / 2, y: along.y + (place.offset?.y ?? 0) - size[1] / 2, w: size[0], h: size[1] });
  });
  return true;
}

/** With more lines than this, the words are only kept off the things: looking at every other line takes too long. */
const MANY = 200;

/** Puts a list of things on the graph. */
export function draw(graph: Graph, items: Item[]): void {
  // Those that are to be given a way need none found for them first.
  const router = waysReady() || items.filter((item) => item.kind === 'line').length > MOST_WAYS ? 'orth' : 'manhattan';
  const cells = items.map((item, z) => (item.kind === 'line' ? graph.createEdge(edgeOf(item as Line, z, router)) : graph.createNode(nodeOf(item as Node, z))));
  graph.resetCells(cells);
  tidy(graph);
}

let registered = false;
/**
 * Makes the shapes a board is drawn with, each of them HTML. `parts`: the
 * components the board brings. `fill`: puts into the box of an html thing what runs there.
 */
export function shapes(next: Given): void {
  given = next;
  heights.clear();
  if (registered) return;
  registered = true;
  Graph.registerRouter(WAY, goes as never, true);
  for (const shape of ['ink-part', 'ink-frame', 'ink-html']) {
    Shape.HTML.register({
      shape, effect: ['data'],
      html(cell) {
        const item = cell.getData<Node>();
        const box = document.createElement('div');
        if (shape === 'ink-html') {
          box.className = 'ink-html';
          given!.fill(box, item);
        } else {
          box.className = 'ink-holder';
          box.innerHTML = partHtml(item, given!.parts);
        }
        return box;
      },
    });
  }
}

/** Around all of the things: where they are, and how far they reach. */
export function around(items: Item[], parts: Board['parts'] = {}): { x: number; y: number; width: number; height: number } {
  const at = items.flatMap((item) => (item.kind === 'line'
    ? [(item as Line).from, (item as Line).to].filter((end): end is [number, number] => typeof end !== 'string')
    : [[(item as Node).x, (item as Node).y], [(item as Node).x + (item as Node).w, (item as Node).y + fitted(item as Node, parts)]] as [number, number][]));
  if (!at.length) return { x: 0, y: 0, width: SIZES.frame[0], height: SIZES.frame[1] / 2 };
  const [xs, ys] = [at.map(([x]) => x), at.map(([, y]) => y)];
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}
