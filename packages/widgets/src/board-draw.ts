// How a board is drawn, by AntV X6. One drawing for both: the page a reader is
// given and the canvas it is changed on, so that neither can look unlike the other.

import { Graph, Shape, type Cell, type Edge, type EdgeMetadata, type Node as CellNode, type NodeMetadata } from '@antv/x6';

import { safeHtml } from '../../core/src/shared/blocks/safe.ts';
import { SIDES, SIZES, type Board, type End, type Item, type Line, type Node, type Part, type Side, type Tone } from './board.ts';

// --- Looks ----------------------------------------------------------------------------------------

/** Which of the interface's own colours each tone is. */
const HUES: Record<Tone, string> = { gray: 'var(--ink-3)', blue: 'var(--blue)', green: 'var(--green)', yellow: 'var(--yellow)', orange: 'var(--orange)', red: 'var(--red)' };
const tint = (share: number) => `color-mix(in oklab, var(--hue) ${share}%, var(--raise))`;

/**
 * Every colour, corner and letter is one of the interface's (packages/ui/src/tokens.css),
 * and its buttons, chips, fields, rows and switches are the interface's own (parts.css):
 * a board looks like what it stands in, on light paper and on dark.
 */
export const BOARD_CSS = [
  ...Object.entries(HUES).map(([tone, hue]) => `.tone-${tone}{--hue:${hue}}`),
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
  '.inkboard .ink-card{display:flex;flex-direction:column;justify-content:center;gap:var(--space-1);padding:var(--space-3) var(--space-4);border:var(--hair) solid var(--line-2);border-radius:var(--radius-m);background:var(--raise)}',
  `.inkboard :is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)>.ink-card{border-color:${tint(45)};background:${tint(12)}}`,
  '.inkboard .ink-part h3{font-weight:var(--weight-strong)}',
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
  '.inkboard .ink-callout{display:flex;flex-direction:column;justify-content:center;padding:var(--space-3) var(--space-4);border-radius:var(--radius-s);background:var(--hover)}',
  `.inkboard :is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)>.ink-callout{background:${tint(16)}}`,
  '.inkboard .ink-stat{align-items:flex-start}',
  '.inkboard .ink-stat strong{font:var(--font-title);font-size:28px;line-height:36px}',
  '.inkboard .ink-person{justify-content:flex-start}',
  '.inkboard .ink-person>i{flex:none;display:grid;place-items:center;width:var(--size-l);height:var(--size-l);border-radius:50%;background:var(--press);font-style:normal;font-weight:var(--weight-strong)}',
  `.inkboard :is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red) .ink-person>i{background:${tint(36)}}`,
  '.inkboard .ink-part .ink-text{display:flex;flex-direction:column;justify-content:center;color:var(--ink)}',
  '.inkboard .ink-heading{display:flex;flex-direction:column;justify-content:center;font:var(--font-head)}',
  '.inkboard .ink-section{padding:var(--space-2) var(--space-3);border:var(--hair) solid var(--line-2);border-radius:var(--radius-l);background:var(--hover);color:var(--ink-2)}',
  `.inkboard :is(.tone-gray,.tone-blue,.tone-green,.tone-yellow,.tone-orange,.tone-red)>.ink-section{border-color:${tint(45)};background:${tint(8)}}`,
  '.inkboard .ink-words{fill:var(--ink-2);font-family:var(--sans)}',
  '.inkboard .ink-line{fill:none;stroke:var(--ink-3);stroke-width:1.25}',
  '.inkboard .ink-line:not(.tone-none){stroke:var(--hue)}',
  '.inkboard marker path{fill:context-stroke;stroke:context-stroke}',
  '.inkboard .ink-label-ground{fill:var(--page)}',
  // Where a line is drawn from. Only the canvas shows them.
  '.inkboard .ink-port{fill:var(--raise);stroke:var(--accent);stroke-width:1;opacity:0}',
  '.inkboard .ink-html{width:100%;height:100%;overflow:hidden;border:var(--hair) solid var(--line-2);border-radius:var(--radius-m);background:var(--raise)}',
  '.inkboard .ink-html>iframe{display:block;width:100%;height:100%;border:0}',
].join('\n');

// --- Components -----------------------------------------------------------------------------------

const escaped = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
const lined = (lines: string[]) => lines.map(escaped).join('<br>');

/** Each as the interface draws it (packages/ui/src/parts.css): `first` is the first line of its words, `rest` the others. */
const DRAWN: Record<Part, (first: string, rest: string[]) => string> = {
  card: (first, rest) => `<div class="ink-card"><h3>${escaped(first)}</h3>${rest.length ? `<p>${lined(rest)}</p>` : ''}</div>`,
  button: (first) => `<span class="button button-main ink-fill">${escaped(first)}</span>`,
  tag: (first) => `<span class="chip ink-fill">${escaped(first)}</span>`,
  list: (first, rest) => `<div class="ink-card ink-list"><h3>${escaped(first)}</h3>${rest.map((line) => `<div class="row"><span class="row-label">${escaped(line)}</span></div>`).join('')}</div>`,
  segments: (first, rest) => `<div class="segments ink-fill" style="--of:${rest.length + 1};--at:0">${[first, ...rest].map((line, at) => `<button tabindex="-1"${at ? '' : ' aria-pressed="true"'}><span>${escaped(line)}</span></button>`).join('')}</div>`,
  switch: (first) => `<div class="ink-card ink-across"><span>${escaped(first)}</span><span class="switch" role="switch" aria-checked="true"><span></span></span></div>`,
  field: (first, rest) => `<div class="ink-stack"><label>${escaped(first)}</label><div class="field">${escaped(rest.join(' '))}</div></div>`,
  callout: (first, rest) => `<div class="ink-callout">${lined([first, ...rest])}</div>`,
  stat: (first, rest) => `<div class="ink-card ink-stat"><strong>${escaped(first)}</strong><p>${lined(rest)}</p></div>`,
  person: (first, rest) => `<div class="ink-card ink-across ink-person"><i>${escaped([...first][0] ?? '')}</i><div><h3>${escaped(first)}</h3>${rest.length ? `<p>${lined(rest)}</p>` : ''}</div></div>`,
  text: (first, rest) => `<p class="ink-text">${lined([first, ...rest])}</p>`,
  heading: (first, rest) => `<h2 class="ink-heading">${lined([first, ...rest])}</h2>`,
  frame: (first) => `<div class="ink-section"><h3>${escaped(first)}</h3></div>`,
};

/** What a component shows: its HTML with these words in it. */
export function partHtml(item: Pick<Node, 'kind' | 'text' | 'tone'>, parts: Board['parts'] = {}): string {
  const [first = '', ...rest] = (item.text ?? '').split('\n');
  const known = Object.hasOwn(DRAWN, item.kind) ? DRAWN[item.kind as Part] : null;
  const own = Object.hasOwn(parts, item.kind) ? parts[item.kind] : null;
  // One a board brings was written by somebody. It is held to what a block somebody defined is (safe.ts), and
  // its links lead nowhere: this is drawn in the app itself.
  const inside = known ? known(first, rest) : own ? safeHtml(own.html.replace(/\{(title|body)\}/gu, (_, what: string) => (what === 'title' ? escaped(first) : lined(rest))), '').replace(/<(\/?)a(?=[\s>])/gu, '<$1span') : '';
  return `<div class="ink-part tone-${item.tone ?? 'none'}">${inside}</div>`;
}

/** What was measured, as long as the same parts are drawn. */
const heights = new Map<string, number>();
/** How tall it has to be at this width for all that is in it. */
function fitted(item: Node, parts: Board['parts']): number {
  if (item.kind === 'html' || item.kind === 'frame') return item.h;
  const key = JSON.stringify([item.kind, item.w, item.text]);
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
    id: item.id, shape: shapeOf(item.kind), x: item.x, y: item.y, width: item.w, height: fitted(item, given?.parts),
    // What frames other things lies under all of them.
    zIndex: item.kind === 'frame' ? z - 10_000 : z,
    data: { ...item },
    attrs: { body: { class: 'ink-body' } },
    ports: {
      groups: Object.fromEntries(SIDES.map((side) => [side, { position: side, attrs: { circle: { r: 4, magnet: true, class: 'ink-port' } } }])),
      items: SIDES.map((side) => ({ id: side, group: side })),
    },
  };
}

const terminal = (end: End, side?: Side) => (typeof end !== 'string' ? { x: end[0], y: end[1] } : side ? { cell: end, port: side } : { cell: end, anchor: 'center', connectionPoint: 'boundary' });

function lineLooks(item: Line) {
  const tone = `tone-${item.tone ?? 'none'}`;
  return {
    attrs: { line: { class: `ink-line ${tone}`, targetMarker: item.head === false ? null : { name: 'classic', size: 8 }, strokeDasharray: null } },
    labels: item.text ? [{ attrs: { label: { text: item.text, class: 'ink-words', fontSize: 12 }, body: { class: 'ink-label-ground' } } }] : [],
  };
}

/** `router`: the one that goes around things takes long where there are very many lines. */
export function edgeOf(item: Line, z: number, router: 'manhattan' | 'orth' = 'manhattan'): EdgeMetadata {
  const between = typeof item.from === 'string' && typeof item.to === 'string';
  return {
    // Under the things, so that where they are taken hold of stays free; over what frames them.
    id: item.id, shape: 'edge', zIndex: z - 5000, data: { ...item },
    source: terminal(item.from, item.fromSide), target: terminal(item.to, item.toSide),
    // Between two things it goes in right angles, around them. From or to a point it is straight.
    // What frames things is not in the way of the lines between them.
    ...(between ? { router: router === 'orth' ? { name: 'orth' } : { name: 'manhattan', args: { padding: 16, excludeShapes: ['ink-frame'] } }, connector: { name: 'rounded', args: { radius: 8 } } } : {}),
    ...lineLooks(item),
  };
}

/** Draws again what is now said of it: its words, its place, its size, and a line's ends. */
export function redraw(cell: Cell, item: Item): void {
  cell.setData({ ...item }, { overwrite: true });
  if (item.kind === 'line') {
    const edge = cell as Edge;
    const { source, target, router, connector } = edgeOf(item as Line, 0);
    edge.setSource(source as never);
    edge.setTarget(target as never);
    if (router) { edge.setRouter(router as never); edge.setConnector(connector as never); } else { edge.removeRouter(); edge.removeConnector(); }
    const { attrs, labels } = lineLooks(item as Line);
    edge.setAttrs(attrs);
    if ((item as Line).head === false) edge.removeAttrByPath('line/targetMarker');
    edge.setLabels(labels);
    return;
  }
  const node = cell as CellNode;
  const { x, y, w } = item as Node;
  const at = node.getPosition();
  if (Math.abs(at.x - x) >= 0.5 || Math.abs(at.y - y) >= 0.5) node.setPosition(x, y);
  const height = fitted(item as Node, given?.parts);
  const size = node.getSize();
  if (size.height !== height || size.width !== w) node.resize(w, height);
}
/** What a cell is now, as a thing of the list. */
export function itemOf(cell: Cell): Item {
  const said = cell.getData<Item>();
  if (cell.isEdge()) {
    const end = (at: ReturnType<Edge['getSource']>): End => ('cell' in at ? String(at.cell) : [Math.round((at as { x: number }).x), Math.round((at as { y: number }).y)]);
    const side = (key: 'fromSide' | 'toSide', at: ReturnType<Edge['getSource']>) => ('port' in at && at.port ? { [key]: at.port as Side } : {});
    const { fromSide: _from, toSide: _to, ...rest } = said as Line;
    return { ...rest, id: cell.id, from: end(cell.getSource()), to: end(cell.getTarget()), ...side('fromSide', cell.getSource()), ...side('toSide', cell.getTarget()) };
  }
  const node = cell as CellNode;
  const [{ x, y }, { width, height }] = [node.getPosition(), node.getSize()];
  const before = said as Node;
  // Only what was moved or sized is said anew: one that grew for its words has not been given another height.
  const near = (now: number, was: number) => (Math.abs(now - was) < 0.5 ? was : Math.round(now));
  // The cell's own id: one that was pasted still carries the data of what it is a copy of.
  return { ...before, id: cell.id, x: near(x, before.x), y: near(y, before.y), w: near(width, before.w), h: Math.abs(height - fitted(before, given?.parts)) < 0.5 ? before.h : Math.round(height) };
}

/** Where a cell stands in the list: lines and frames are drawn lower than their place in it. */
const placeOf = (cell: Cell) => (cell.getZIndex() ?? 0) + (cell.isEdge() ? 5000 : cell.getData<Item>().kind === 'frame' ? 10_000 : 0);
/** Everything on the graph, the lowest first. */
export const itemsOf = (graph: Graph): Item[] => graph.getCells().toSorted((a, b) => placeOf(a) - placeOf(b)).map(itemOf);

/** Puts a list of things on the graph. */
export function draw(graph: Graph, items: Item[]): void {
  const router = items.filter((item) => item.kind === 'line').length > 150 ? 'orth' : 'manhattan';
  const cells = items.map((item, z) => (item.kind === 'line' ? graph.createEdge(edgeOf(item as Line, z, router)) : graph.createNode(nodeOf(item as Node, z))));
  graph.resetCells(cells);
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
