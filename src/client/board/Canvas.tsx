// A board, on a canvas that takes the whole window. Things are put down, moved,
// sized, written in and joined by lines here; what draws them is what a reader
// sees them with. AntV X6 does the holding of things. Several can have it open
// at once: what the board is lies in the shared document of its text (live.ts),
// and what readers get of it is taken as it goes (picture.ts).

import { Clipboard, Dnd, Graph, Selection, Snapline, Transform, type Cell, type Edge, type Node as CellNode } from '@antv/x6';
import * as React from 'react';
import * as Y from 'yjs';

import '#core/shared/board.ts';
import { t } from '#core/shared/words.ts';
import { mergeKept, mergeText } from '#merge/words.ts';
import { joinLive, liveName, readLive, readyLive, tookLive } from '#board/live.ts';
import { BOARD_CSS, edgeOf, itemOf, letters, nodeOf, redraw, shapes, tidy } from '#board/draw.ts';
import { retyped } from '#board/kinds/charts.ts';
import { tableFrom, ticked, withBoxes } from '#board/rows.ts';
import { bent, pointGone, scaled, strokesOf, type Stroke } from '#board/shape.ts';
import { fromSvg, type Tag } from '#board/svg.ts';
import { loadWays } from '#board/ways.ts';
import { aligned, boardCode, boardFrom, boardIds, FAR, freeSpot, LONGEST, SIZES, sizeOf, WORDS, type Align, type Area, type Group, type Item, type Line, type Node, type Side, type Tone } from '#board/board.ts';
import { SANDBOX } from '#widgets/host.ts';
import { postOfBody } from '#core/shared/model.ts';
import { DecideHere } from '../Changes.tsx';
import { Screen, type OnHand } from '../Hand.tsx';
import { useAllPosts, useWorld } from '../library.tsx';
import { isPicture, keepPicture as sendPicture, PICTURES, whyNot, whyNotSent } from '../sync/files.ts';
import { isDark } from '../theme.ts';
import { Button, Dialog, Notes, say, sure, tip } from '../ui/ui.tsx';
import { makeWidget } from '../widgets.ts';
import { SHAPES, wordsFor } from './kinds.ts';
// By its file: the library gives no name for it.
import AVOID from '../../../node_modules/libavoid-js/dist/libavoid.wasm?url';
import { Anchors, type Held } from './Anchors.tsx';
import { Hold } from './Hold.tsx';
import { keepLive, raise, reads, type Live } from './live.ts';
import { keepMarks, type Mark } from './marks.ts';
import { Inspect, type Change } from './Inspect.tsx';
import { Tool as BarTool } from './parts.tsx';
import { Pick, stay, type Picked } from './Pick.tsx';
import { inText, keepPicture, type Picture, type Place } from './picture.ts';
import { hear } from './pointer.ts';
import { keepRows, type Rows } from './rows.ts';
import { Seen, signal } from './Seen.tsx';
import { Shelf } from './Shelf.tsx';
import { keepFingers } from './touch.ts';
import { holds, keepTools, TOOL_KEYS, TOOLS, type Made, type Tool } from './tools.ts';
import { WritingField, type Box, type Writing } from './Writing.tsx';


/** How near and how far it can be looked at. */
const [FARTHEST, CLOSEST] = [0.1, 4];
/** Room that the bars over it keep free. */
const EDGE = { left: 72, right: 32, top: 68, bottom: 60 };

/** Of how many things that are held the others are told. */
const HELD = 40;
/** No two on one board get the same, whoever puts it there. */
const newId = () => crypto.randomUUID();
/** Beside the words of what was copied here, on the browser's clipboard: that this is still the latest of what was copied. */
const COPIED = 'application/x-inkstone-board';

/** A picture is put down in its own proportions, its longer side no longer than the component is wide. */
const sized = (src: string) => new Promise<{ w: number; h: number } | undefined>((done) => {
  const image = new Image();
  image.addEventListener('load', () => {
    const { naturalWidth: w, naturalHeight: h } = image;
    const by = Math.min(1, SIZES.image[0] / Math.max(w, h));
    done(w && h ? { w: Math.max(24, Math.round(w * by)), h: Math.max(24, Math.round(h * by)) } : undefined);
  });
  image.addEventListener('error', () => done(undefined));
  image.src = src;
});

/** Whether what is on the graph and things of these kinds are still a board (`holds`). */
const fits = (at: Graph, kinds: readonly string[]) => holds([...at.getCells().map((cell) => itemOf(cell).kind), ...kinds]);
/** The same, and says so where they are not. */
const takes = (at: Graph, kinds: readonly string[]) => {
  if (fits(at, kinds)) return true;
  say(t('Limit reached'), { bad: true });
  return false;
};

/** Where nothing is shared, the board is this browser's alone, and its picture goes into the text the way any change by hand does. */
function byHand(on: OnHand, code: string, map: Y.Map<unknown>): Place {
  let last = code;
  return {
    now: () => on.name,
    holds: () => Promise.resolve(last),
    heard: () => Promise.resolve(),
    put: async (next) => { await on.save(last, () => next); last = next; map.doc!.transact(() => tookLive(map, next)); return true; },
    watch: () => () => undefined,
  };
}

/** What runs in an html thing is a widget of its own, made once for its code. */
const made = new Map<string, Promise<string>>();
function pageOf(code: string): Promise<string> {
  let name = made.get(code);
  if (!name) {
    name = makeWidget(code).then((outcome) => {
      if ('wrong' in outcome) throw Object.assign(new Error(outcome.wrong.message), { name: 'Said' });
      return outcome.made.src.split('/').at(-1)!;
    });
    made.set(code, name);
    name.catch(() => made.delete(code));
  }
  return name;
}
function fill(box: HTMLElement, item: Node): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', SANDBOX);
  frame.title = t('Widget');
  box.append(frame);
  void pageOf(item.code!).then((name) => { frame.src = `/widget/${name}#theme=${isDark() ? 'dark' : 'light'}`; }, (error: Error) => say(error.message, { bad: true }));
}

/** The code of an html thing as it is typed: of a new one, or of one that is there, as it was then. */
interface Coding { item: Node | null; code: string }
/** So long after the middle button, what is pasted is what that button brought, where a system pastes with it. */
const MIDDLE_MS = 300;
/** Under this many points on the screen from where it began, a line that was let go on the ground was a slip. */
const SLIP = 24;
/** The ends a held line is taken elsewhere by: dots, as an arrowhead would say which way it points. */
const END = { attrs: { d: 'M -5 0 a 5 5 0 1 0 10 0 a 5 5 0 1 0 -10 0 Z', fill: 'var(--raise)', stroke: 'var(--accent)', 'stroke-width': 1.5 } };

/** How round a step of a flow is, where what it comes after says nothing of it. */
const STEP = 16;
const TOOL_ICONS = { select: 'pointer', box: 'square', oval: 'oval', line: 'slant', pencil: 'pencil', text: 'type' } as const;
const toolNames = (): Record<Tool, string> => ({ select: t('Select'), box: t('Rectangle'), oval: t('Oval'), line: t('Line'), pencil: t('Pencil'), text: t('Text') });

/** Where words are written in a thing: over it, or for a line in the middle of it. */
function boxOf(at: Graph, cell: Cell): Box {
  const box = at.localToGraph(cell.isNode() ? cell.getBBox() : at.getCellsBBox([cell])!);
  const s = at.zoom();
  const [w, h] = cell.isNode() ? [box.width, box.height] : [160 * s, 28 * s];
  return { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, w, h, s };
}

/** A tag as the browser read it, for `fromSvg`. */
const tagOf = (element: Element): Tag => ({
  name: element.localName,
  at: Object.fromEntries([...element.attributes].map(({ name, value }) => [name, value])),
  inside: [...element.childNodes].flatMap((one): (Tag | string)[] => (one instanceof Element ? [tagOf(one)] : one.nodeType === 3 ? [one.textContent ?? ''] : [])),
});

/** What of the chosen can be copied: a line that is joined to what is not chosen would bring that with it. */
const copyable = (chosen: Cell[]) => chosen.filter((cell) => !cell.isEdge() || [cell.getSourceCell(), cell.getTargetCell()].every((end) => !end || chosen.includes(end)));

/** `onWrong`: it cannot be drawn. */
export default function Canvas({ on, code, onClose, onWrong }: { on: OnHand; code: string; onClose: () => void; onWrong: (error: Error) => void }) {
  const { sync, others } = useWorld();
  const { body } = on;
  /** Which board, once that is known: all who open it go by the same. Until then nothing can be put on it, and the buttons that would wait. */
  const [board, setBoard] = React.useState<string | null>(null);
  /** Put back to an older copy, a text is another document. */
  const epoch = React.useSyncExternalStore(sync.subscribe, () => (body ? sync.epoch(body) : 0));
  const [stage, setStage] = React.useState<HTMLDivElement | null>(null);
  const graph = React.useRef<Graph | null>(null);
  const live = React.useRef<Live | null>(null);
  const picture = React.useRef<Picture | null>(null);
  const [view] = React.useState(signal);
  const [picked, setPicked] = React.useState<Picked | null>(null);
  const [writing, setWriting] = React.useState<Writing | null>(null);
  const [can, setCan] = React.useState({ undo: false, redo: false });
  const [zoom, setZoom] = React.useState(1);
  const [tool, setTool] = React.useState<Tool>('select');
  const inHand = React.useRef(tool);
  inHand.current = tool;
  /** The group whose things are taken hold of one by one, since it was pressed twice. */
  const opened = React.useRef<string | null>(null);
  /** The outline whose points are taken hold of, and which of them. */
  const [bending, setBending] = React.useState<{ id: string; held: Held | null } | null>(null);
  const bends = React.useRef(bending);
  bends.current = bending;
  const [coding, setCoding] = React.useState<Coding | null>(null);
  const [inside, setInside] = React.useState<{ item: Node; on: OnHand } | null>(null);
  /** What an agent has just changed. */
  const [marks, setMarks] = React.useState<Mark[]>([]);
  const posts = useAllPosts();
  const post = body ? posts.find((one) => one.id === postOfBody(body)) : undefined;
  /** The button the components hang on, while they are shown. */
  const [adding, setAdding] = React.useState<HTMLElement | null>(null);
  /** Which components were looked at, which is where one looks again. */
  const [group, setGroup] = React.useState<Group>('shapes');
  /** The components this board brings of its own. */
  const [parts, setParts] = React.useState(() => boardFrom(code).parts);
  const brought = React.useRef(parts);
  brought.current = parts;
  const chooser = React.useRef<HTMLInputElement>(null);
  /** Where the pointer is on the board, while it is over it. */
  const pointer = React.useRef<{ x: number; y: number } | null>(null);
  /** When the middle button was last pressed or let go. */
  const middle = React.useRef(-MIDDLE_MS);
  /** What a component dragged from the shelf is carried by, and what is called when it is let go. */
  const carrier = React.useRef<Dnd | null>(null);
  const drawn = React.useRef<(one: Made) => void>(() => undefined);
  const drop = React.useRef<(kind: string, x: number, y: number) => void>(() => undefined);
  /** The words that are being written, until they are put on their thing, and what stands in the field. */
  const open = React.useRef<Writing | null>(null);
  open.current = writing;
  const typed = React.useRef('');
  /** The words that found no room to be put back and stay in their field, by their thing; and whether Escape is leaving it. */
  const unplaced = React.useRef<string | null>(null);
  const escaped = React.useRef(false);
  const putWords = React.useRef<(words: string) => void>(() => undefined);
  /** What was last copied here. `mark`: what the browser's clipboard was told beside it, '' while it was told nothing. */
  const copied = React.useRef<{ mark: string; words: string } | null>(null);

  const fit = React.useCallback(() => {
    const at = graph.current;
    if (!at || !stage) return;
    const all = at.getCells().length ? at.getCellsBBox(at.getCells())! : { x: 0, y: 0, width: 0, height: 0 };
    const [wide, high] = [stage.clientWidth - EDGE.left - EDGE.right, stage.clientHeight - EDGE.top - EDGE.bottom];
    const s = Math.max(FARTHEST, Math.min(1, wide / Math.max(1, all.width), high / Math.max(1, all.height)));
    at.zoomTo(s);
    at.translate(EDGE.left + (wide - all.width * s) / 2 - all.x * s, EDGE.top + (high - all.height * s) / 2 - all.y * s);
  }, [stage]);

  /** Where what is chosen is now. */
  const look = React.useCallback(() => {
    const at = graph.current;
    if (!at) return;
    const cells = at.getSelectedCells();
    if (!cells.length) return setPicked(null);
    // A line's bar keeps off what it joins as well, whose words are beside it.
    const about = cells.flatMap((cell) => (cell.isEdge() ? [cell, ...[cell.getSourceCell(), cell.getTargetCell()].filter((end) => end !== null)] : [cell]));
    const box = at.localToGraph(at.getCellsBBox(about)!);
    const items = cells.map(itemOf);
    const lines = items.filter((item) => item.kind === 'line') as Line[];
    setPicked({
      ids: cells.map((cell) => cell.id), items,
      left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height,
      html: items.length === 1 && items[0]!.kind === 'html' ? items[0]!.id : null,
      copies: copyable(cells).length > 0,
      things: items.length - lines.length,
      shapes: items.every((item) => SHAPES.includes(item.kind)),
      words: items.length === 1 && (items[0]!.kind === 'chart' || items[0]!.kind === 'list') ? { [items[0]!.kind]: items[0]!.text ?? '' } : {},
      line: lines.length === items.length ? { dashed: Boolean(lines[0]!.dashed), head: lines[0]!.head !== false } : null,
    });
  }, []);

  const write = React.useCallback((cell: Cell, fresh = false) => {
    // Another field would take the place of the words that are still to be put somewhere.
    if (unplaced.current) return;
    const item = itemOf(cell);
    if (item.kind === 'path') { graph.current!.clearTransformWidgets(); return setBending({ id: item.id, held: null }); }
    if (item.kind === 'html') return setCoding({ item: item as Node, code: (item as Node).code! });
    typed.current = item.text ?? '';
    setWriting({ id: cell.id, item, fresh, ...boxOf(graph.current!, cell) });
  }, []);

  /** One step, to be taken back at once. `run`: it goes on with the step before of the same name. */
  const step = React.useCallback((work: (at: Graph) => void, run?: string) => {
    const at = graph.current;
    if (!at) return;
    live.current!.step(run);
    at.startBatch('hand');
    work(at);
    at.stopBatch('hand');
    live.current!.flush();
    look();
  }, [look]);

  /** A new thing with its middle at this point of the board. Null where it takes no more. */
  const put = React.useCallback((kind: string, x: number, y: number, rest: Partial<Node> = {}) => {
    if (!graph.current || !takes(graph.current, [kind])) return null;
    const [wide, high] = sizeOf(kind, brought.current);
    const { w = wide, h = high } = rest;
    const item: Node = { id: newId(), kind, x: Math.round((x - w / 2) / 10) * 10, y: Math.round((y - h / 2) / 10) * 10, ...rest, w, h };
    let cell: CellNode;
    step((at) => { cell = at.addNode(nodeOf(item, live.current!.top())); });
    // Further out than a board takes, it was not put there (live.ts).
    if (!graph.current.getCellById(item.id)) return null;
    graph.current.resetSelection(cell!);
    return cell!;
  }, [step]);

  /** What of the board is seen, clear of the bars. */
  const seen = (at: Graph): Area => {
    const from = at.graphToLocal(EDGE.left, EDGE.top);
    const to = at.graphToLocal(stage!.clientWidth - EDGE.right, stage!.clientHeight - EDGE.bottom);
    return { x: from.x, y: from.y, w: to.x - from.x, h: to.y - from.y };
  };
  const centre = (at: Graph) => at.graphToLocal(stage!.clientWidth / 2, stage!.clientHeight / 2);
  /** Free room for something this large, near the middle of what is seen. */
  const room = (at: Graph, kind: string, w: number, h: number) => {
    // What frames other things is no obstacle to them.
    const taken = at.getNodes().filter((node) => kind === 'frame' || node.getData<Node>().kind !== 'frame').map((node) => { const { x, y, width, height } = node.getBBox(); return { x, y, w: width, h: height }; });
    return freeSpot(taken, w, h, centre(at), seen(at));
  };
  /** At this point of the board: a little off it where something was put there a moment ago. */
  const beside = (at: Graph, { x, y }: { x: number; y: number }) => {
    const spot = { x, y };
    const taken = () => at.getNodes().some((node) => Math.abs(node.getPosition().x + node.getSize().width / 2 - spot.x) < 12 && Math.abs(node.getPosition().y + node.getSize().height / 2 - spot.y) < 12);
    while (taken()) { spot.x += 24; spot.y += 24; }
    return spot;
  };
  /** Where there was no room in sight, the board goes to where there was. */
  const reveal = (at: Graph, cells: Cell[]) => {
    const [box, view] = [at.getCellsBBox(cells)!, seen(at)];
    if (box.x < view.x - 1 || box.y < view.y - 1 || box.x + box.width > view.x + view.w + 1 || box.y + box.height > view.y + view.h + 1) at.centerPoint(box.x + box.width / 2, box.y + box.height / 2);
  };

  /** A component put down at `point`, or where there is room. False where it was not. */
  const add = (kind: string, rest: Partial<Node> = {}, point?: { x: number; y: number }) => {
    const at = graph.current;
    if (!at) return false;
    const words = kind === 'html' ? undefined : wordsFor(kind);
    const said = { ...(words ? { text: words } : {}), ...rest };
    let { x, y } = point ?? { x: 0, y: 0 };
    if (!point) {
      const [wide, high] = sizeOf(kind, brought.current);
      const { w = wide, h = high } = said;
      // As large as it will be drawn, which its words may make taller.
      const drawn = nodeOf({ id: '', kind, x: 0, y: 0, ...said, w, h }, 0);
      const spot = room(at, kind, drawn.width!, drawn.height!);
      [x, y] = [spot.x + w / 2, spot.y + h / 2];
    }
    const cell = put(kind, x, y, said);
    if (!cell) return false;
    if (!point) reveal(at, [cell]);
    if (kind !== 'html') write(cell, !words);
    return true;
  };
  /** What a tool has drawn is put where it was drawn, and the hand is free again. A pencil goes on. */
  drawn.current = (one) => {
    if (inHand.current !== 'pencil') setTool('select');
    if (one.kind === 'line') {
      if (!graph.current || !takes(graph.current, ['line'])) return;
      let cell: Cell;
      step((at) => { cell = at.addEdge(edgeOf({ id: newId(), ...one } as Line, live.current!.top())); });
      if (graph.current.getCellById(cell!.id)) graph.current.resetSelection(cell!);
      return;
    }
    const { kind, x = 0, y = 0, w, h, ...rest } = one as Partial<Node> & { kind: string };
    const [wide, high] = [w ?? sizeOf(kind)[0], h ?? sizeOf(kind)[1]];
    const cell = put(kind, x + wide / 2, y + high / 2, { ...rest, x, y, w: wide, h: high });
    if (!cell) return;
    if (kind === 'text') write(cell, true);
    if (kind === 'path') graph.current!.cleanSelection();
  };
  drop.current = (kind, x, y) => add(kind, {}, { x, y });
  const carry = (kind: string, event: PointerEvent) => {
    const at = graph.current;
    if (!at || !carrier.current) return;
    setAdding(null);
    const words = wordsFor(kind);
    const [w, h] = sizeOf(kind, brought.current);
    carrier.current.start(at.createNode(nodeOf({ id: newId(), kind, x: 0, y: 0, w, h, ...(words ? { text: words } : {}) }, 0)), event);
  };

  /** Pictures from this device: sent as a text's are, then put down side by side, at `point` or where there is room. */
  const addPictures = async (files: File[], point?: { x: number; y: number }) => {
    const at = graph.current;
    if (!at || !files.length) return;
    say(t('Uploading'));
    const sent: { text: string; w: number; h: number }[] = [];
    for (const file of files) {
      try {
        // By its place on this site, which holds wherever the site is reached, with `https:` or without.
        const text = new URL(await sendPicture(file), location.href).pathname;
        const [w, h] = SIZES.image;
        sent.push({ text, ...await sized(text) ?? { w, h } });
      } catch (error) {
        say(whyNotSent(error), { bad: true });
      }
    }
    // Closed meanwhile.
    if (graph.current !== at || !sent.length || !takes(at, sent.map(() => 'image'))) return;
    const wide = sent.reduce((all, { w }) => all + w + 20, -20);
    let { x, y } = { x: 0, y: 0 };
    if (point) ({ x, y } = beside(at, { x: point.x - (wide - sent[0]!.w) / 2, y: point.y }));
    else {
      const high = Math.max(...sent.map(({ h }) => h));
      const spot = room(at, 'image', wide, high);
      [x, y] = [spot.x + sent[0]!.w / 2, spot.y + high / 2];
    }
    x -= sent[0]!.w / 2;
    const cells = sent.flatMap((picture) => {
      const cell = put('image', x + picture.w / 2, y, picture);
      x += picture.w + 20;
      return cell ?? [];
    });
    at.resetSelection(cells);
    if (!point && cells.length) reveal(at, cells);
  };

  /** What was copied of a group is a group of its own. */
  const regroup = (cells: Cell[]) => {
    const groups = new Map<string, string>();
    for (const cell of cells) {
      const data = cell.getData<Node>();
      if (!data.group) continue;
      if (!groups.has(data.group)) groups.set(data.group, newId());
      cell.setData({ ...data, group: groups.get(data.group) }, { overwrite: true });
    }
  };
  /** A picture in SVG, each piece of it a thing of its own, all of them together in one group where it says none. */
  const addSvg = (svg: string, point?: { x: number; y: number }) => {
    const at = graph.current;
    const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
    if (!at || root.nodeName !== 'svg') return say(t('This picture cannot be read'), { bad: true });
    // Pasted a second time, its things go by other names and its groups are others: a name that is taken puts nothing down.
    const read = fromSvg(tagOf(root), { prefix: newId().slice(0, 8), taken: new Set(at.getCells().map(({ id }) => id)) }).items;
    // Before it is read as a board, which one of too many things is not.
    if (!takes(at, read.map((item) => (item as Item).kind))) return;
    // What comes from elsewhere is held to what a board takes, as an agent's is.
    const items = boardFrom(JSON.stringify({ board: 1, items: read })).items as Node[];
    if (!items.length) return say(t('This picture cannot be read'), { bad: true });
    const [right, foot] = [Math.max(...items.map(({ x, w }) => x + w)), Math.max(...items.map(({ y, h }) => y + h))];
    const spot = point ?? (() => { const free = room(at, 'path', right, foot); return { x: free.x + right / 2, y: free.y + foot / 2 }; })();
    let cells: Cell[] = [];
    step(() => {
      const top = live.current!.top();
      cells = items.map((item, z) => at.addNode(nodeOf({ ...item, x: Math.round(item.x + spot.x - right / 2), y: Math.round(item.y + spot.y - foot / 2) }, top + z)));
      regroup(cells);
    });
    // None, where one of them was further out than a board takes.
    cells = cells.filter((cell) => at.getCellById(cell.id));
    at.resetSelection(cells);
    if (!point && cells.length) reveal(at, cells);
  };

  // Closed while words were being written, they go on their thing all the same. Before the effect below, which takes the graph down.
  React.useEffect(() => () => { if (open.current) putWords.current(typed.current); }, []);

  React.useEffect(() => {
    if (!stage) return;
    const held = body ? sync.open(body) : { doc: new Y.Doc(), ready: Promise.resolve(), release: () => {} };
    let gone = false;
    let end: (() => void) | null = null;

    /** The graph, on the board of this document. Gives what takes it all down again. */
    const begin = (doc: Y.Doc, standing: Awaited<ReturnType<typeof inText>> | null) => {
      const id = standing?.id ?? boardIds([{ code, name: on.name }])[0]!;
      setBoard(id);
      const map = doc.getMap(liveName(id));
      const place = standing?.place ?? byHand(on, code, map);
      const join = (said: string) => doc.transact(() => joinLive(map, boardCode({ ...boardFrom(said), id })));
      // What it was opened with may be older than what stands there by now, and would take back what came since.
      if (!readLive(map) || place.now() === on.name) join(code);
      doc.transact(() => readyLive(map));
      const first = readLive(map)!.parts;
      shapes({ parts: first, fill });
      setParts(first);

      const holder = document.createElement('div');
      stage.append(holder);
      /** What carries a component in from the shelf, over everything on the canvas. */
      const ghost = document.createElement('div');
      ghost.className = 'hand-drag inkboard';
      stage.parentElement!.append(ghost);
      let rows: Rows | null = null;
      /** The line that is being pulled out of a thing. */
      let pulled: string | null = null;
      const at: Graph = new Graph({
        container: holder, async: false, autoResize: stage,
        // Its own dots are a picture, which knows none of the interface's colours: the stage has them (`dots`).
        grid: { visible: false, size: 1 },
        scaling: { min: FARTHEST, max: CLOSEST },
        // A row that is held goes by itself, and not the thing it is on.
        interacting: (view) => ({ edgeLabelMovable: false, nodeMovable: !rows?.holds(view.cell.id) }),
        // A press on the point of a box is no line yet: it is one once the pointer leaves the point.
        magnetThreshold: 'onleave',
        connecting: {
          // A line that is pulled out of a thing is one more.
          validateMagnet: () => takes(at, ['line']),
          snap: { radius: 24 }, allowBlank: true, allowLoop: false, allowNode: true, allowPort: true, highlight: true,
          // Without ends of its own: given ones would win over the things it is pulled between.
          createEdge() {
            const { source: _from, target: _to, ...edge } = edgeOf({ id: newId(), kind: 'line', from: [0, 0], to: [0, 0] }, live.current!.top());
            pulled = edge.id!;
            return at.createEdge(edge);
          },
        },
      });
      graph.current = at;
      at.use(new Snapline({ enabled: true }));
      // The middle button moves the board, and chooses nothing on the way.
      at.use(new Selection({ enabled: true, multiple: true, rubberband: true, movable: true, showNodeSelectionBox: true, showEdgeSelectionBox: false, pointerEvents: 'none', multipleSelectionModifiers: ['ctrl', 'meta', 'shift'], eventTypes: ['leftMouseDown'] }));
      at.use(new Transform({ resizing: { enabled: true, minWidth: 4, minHeight: 4, orthogonal: true }, rotating: { enabled: true, grid: 1 } }));
      at.use(new Clipboard({ enabled: true }));
      const carried = new Dnd({
        target: at, scaled: true, draggingContainer: ghost,
        getDragNode: (node) => node.clone(), getDropNode: (node) => node.clone(),
        // It is put down as one that was pressed for is, and not as the graph would.
        validateNode: (node) => { const { x, y } = node.getBBox(); const { kind, w, h } = node.getData<Node>(); drop.current(kind, x + w / 2, y + h / 2); return false; },
      });
      carrier.current = carried;

      const mine = keepPicture(map, id, place);
      picture.current = mine;
      // Whoever drew here last may have left before the picture was taken.
      if (place.now() === on.name) mine.check();
      /** The box that words are written in goes where its thing went. */
      const along = () => setWriting((now) => { const cell = now && at.getCellById(now.id); return cell ? { ...now, ...boxOf(at, cell) } : now; });
      let changed: ReturnType<typeof keepMarks> | null = null;
      const hand = keepLive(at, map, stage, {
        done: mine.changed,
        followed: () => { mine.heard(); look(); along(); changed?.followed(); view.tick(); },
        parted: (next) => { shapes({ parts: next, fill }); setParts(next); },
        can: (undo, redo) => setCan({ undo, redo }),
        refused: () => say(t('Limit reached'), { bad: true }),
        failed: onWrong,
      });
      live.current = hand;
      changed = keepMarks(map, at, setMarks);
      rows = keepRows(stage, at, {
        catchUp: hand.catchUp,
        tick: (cell, row) => step(() => { const item = itemOf(cell); redraw(cell, { ...item, text: ticked(item.text ?? '', row) }); }),
        move: (from, to) => { hand.move(from, to); look(); },
      });
      const tools = keepTools(stage, at, () => inHand.current, (one) => drawn.current(one));
      const fingers = keepFingers(stage, at, [FARTHEST, CLOSEST], hand.mark, () => inHand.current !== 'select');
      const unwatch = place.watch((said) => {
        try { join(said); mine.came(said); } catch (error) { onWrong(error as Error); }
      });
      fit();
      setZoom(at.zoom());
      // Keys, and what is pasted, go to the canvas from the start and not only once it was pressed.
      if (document.activeElement === stage.closest('dialog')) stage.focus({ preventScroll: true });

      // Where this one is, for the others on the board.
      let left = false;
      const tell = () => { const spot = pointer.current; if (body && !left) others?.board(body, { id, ...(spot ? { at: [Math.round(spot.x), Math.round(spot.y)] as [number, number] } : {}), picked: at.getSelectedCells().slice(0, HELD).map((cell) => cell.id) }); };
      const point = (event: PointerEvent) => {
        const { x, y } = at.clientToLocal(event.clientX, event.clientY);
        pointer.current = { x, y };
        tell();
      };
      const away = () => { pointer.current = null; tell(); };
      stage.addEventListener('pointermove', point);
      stage.addEventListener('pointerleave', away);
      tell();

      /** The dots of the ground go with what lies on it, and are never close together. */
      const dots = () => {
        const [s, { tx, ty }] = [at.zoom(), at.translate()];
        stage.style.setProperty('--dots', `${(s < 0.6 ? 80 : 20) * s}px`);
        stage.style.backgroundPosition = `${tx}px ${ty}px`;
      };
      dots();
      const moved = () => { dots(); setZoom(at.zoom()); along(); look(); view.tick(); };
      at.on('scale', moved);
      at.on('translate', moved);
      at.on('cell:changed', view.tick);
      // The dots it is sized by are on the one thing that is chosen, and on nothing else.
      const handles = () => {
        const [one, another] = at.getSelectedCells();
        if (one?.isNode() && !another && bends.current?.id !== one.id) at.createTransformWidget(one); else at.clearTransformWidgets();
      };
      at.on('selection:changed', ({ added, removed }) => {
        // With one of a group come the others, unless the group was opened.
        const groupOf = (cell: Cell) => cell.getData<Node>()?.group;
        if (added.length && !added.some((cell) => groupOf(cell) === opened.current)) opened.current = null;
        const groups = new Set(at.getSelectedCells().map(groupOf).filter((group) => group !== undefined && group !== opened.current));
        const more = groups.size ? at.getCells().filter((cell) => groups.has(cell.getData<Node>()?.group) && !at.isSelected(cell)) : [];
        if (more.length) return void at.select(more);
        for (const cell of removed) if (cell.isEdge() && at.getCellById(cell.id)) { cell.removeTools(); at.findViewByCell(cell)?.removeClass('ink-picked'); }
        const cells = at.getSelectedCells();
        if (bends.current && (cells.length !== 1 || cells[0]!.id !== bends.current.id)) { bends.current = null; setBending(null); }
        for (const cell of cells) {
          if (!cell.isEdge()) continue;
          at.findViewByCell(cell)?.addClass('ink-picked');
          cell.removeTools();
          // The ends of the one line that is held can be taken elsewhere.
          if (cells.length === 1) cell.addTools([{ name: 'source-arrowhead', args: END }, { name: 'target-arrowhead', args: END }]);
        }
        handles();
        look();
        tell();
      });
      at.on('node:click', handles);
      at.on('node:change:position', look);
      at.on('node:change:size', look);
      at.on('node:resized', ({ node }) => redraw(node, itemOf(node)));
      /** A line that was pulled out of a thing and let go on the ground gets a thing there to go to, in one step with it. */
      const grow = (edge: Edge) => {
        const source = edge.getSourceCell();
        if (!source?.isNode()) return;
        const [from, to] = [source.getBBox(), edge.getTargetPoint()];
        const [dx, dy] = [to.x - from.x - from.width / 2, to.y - from.y - from.height / 2];
        const [out, down] = [Math.abs(dx) - from.width / 2, Math.abs(dy) - from.height / 2];
        if (Math.max(out, down) * at.zoom() < SLIP) return void edge.remove();
        const { kind: was, radius } = source.getData<Node>();
        // What a flow goes on with is another of the same, but after its start and after a question a step.
        const kind = SHAPES.includes(was) && was !== 'diamond' ? was : 'box';
        const round = kind !== 'box' ? {} : was === 'box' && radius !== undefined && radius * 2 < from.height ? { radius } : was === 'box' && radius === undefined ? {} : { radius: STEP };
        const [w, h] = sizeOf(kind);
        const across = out > down;
        const side: Side = across ? (dx > 0 ? 'left' : 'right') : (dy > 0 ? 'top' : 'bottom');
        // Where it is nearly in line with where the line comes from, it is in line.
        const snap = (value: number, size: number, level: number) => (Math.abs(value - level) < 40 ? level - size / 2 : Math.round((value - size / 2) / 10) * 10);
        const x = across ? Math.round((dx > 0 ? to.x : to.x - w) / 10) * 10 : snap(to.x, w, from.x + from.width / 2);
        const y = across ? snap(to.y, h, from.y + from.height / 2) : Math.round((dy > 0 ? to.y : to.y - h) / 10) * 10;
        // The line stays off too, which was pulled out for this.
        if (!takes(at, [kind])) return void edge.remove();
        const node = at.addNode(nodeOf({ id: newId(), kind, x, y, w, h, ...round }, hand.top()));
        edge.setTarget({ cell: node.id, port: side });
        redraw(edge, itemOf(edge));
        // Once the graph is done with the press, which chooses what it began on.
        window.setTimeout(() => { if (!left && at.getCellById(node.id)) { at.resetSelection(node); write(node, true); } });
      };
      // A line goes by right angles only while both of its ends are at things.
      // Put back where it was, nothing of it is different and it would keep the way it was drawn anew with.
      at.on('edge:connected', ({ edge }: { edge: Edge }) => { redraw(edge, itemOf(edge)); tidy(at); });
      // Let go on the ground, the graph says of a line that was pulled out only that the press on it is over.
      at.on('edge:mouseup', ({ edge }) => {
        const was = pulled;
        pulled = null;
        if (edge.id === was && !edge.getTargetCellId() && at.getCellById(edge.id)) grow(edge);
      });
      // What lies in a frame goes along with it.
      let within: CellNode[] = [];
      at.on('node:mousedown', ({ e, node }) => {
        // What is dragged is what is held, and with one of a group come the others.
        if (!at.isSelected(node) && !e.shiftKey && !e.metaKey && !e.ctrlKey) at.resetSelection(node);
        const frame = node.getBBox();
        within = node.getData<Node>().kind === 'frame' ? at.getNodes().filter((other) => other !== node && frame.containsRect(other.getBBox()) && !at.isSelected(other)) : [];
      });
      let was: { x: number; y: number } | null = null;
      at.on('node:move', ({ node }) => { was = node.getPosition(); });
      at.on('node:moving', ({ node }) => {
        // The bar of what is held would lie over where it goes.
        stage.toggleAttribute('data-moving', true);
        const now = node.getPosition();
        if (was) for (const other of within) other.translate(now.x - was.x, now.y - was.y);
        was = now;
      });
      at.on('node:moved', () => stage.toggleAttribute('data-moving', false));
      // Pressed twice, a box is ticked and ticked no more, and nothing is written.
      at.on('cell:dblclick', ({ cell }) => {
        const { group } = cell.getData<Node>();
        if (group && opened.current !== group) { opened.current = group; at.resetSelection(cell); return; }
        if (!rows!.boxed()) write(cell);
      });
      at.on('blank:dblclick', ({ x, y }) => { const cell = put('text', x, y); if (cell) write(cell, true); });

      // Each time the pointer goes down, what follows is a step of its own.
      const taken = (event: PointerEvent) => {
        if ((event.target as Element).closest('textarea')) return;
        // Words that are being written are done with first.
        const field = document.activeElement;
        if (field instanceof HTMLTextAreaElement) field.blur();
        hand.step();
      };
      stage.addEventListener('pointerdown', taken, true);
      // The wheel moves it about; with Control or Command, or two fingers apart, it comes nearer.
      const wheel = (event: WheelEvent) => {
        event.preventDefault();
        if (!(event.ctrlKey || event.metaKey)) return void at.translateBy(-event.deltaX, -event.deltaY);
        const from = stage.getBoundingClientRect();
        const [px, py] = [event.clientX - from.left, event.clientY - from.top];
        const local = at.graphToLocal(px, py);
        const s = Math.min(CLOSEST, Math.max(FARTHEST, at.zoom() * Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.004)));
        at.zoomTo(s);
        at.translate(px - local.x * s, py - local.y * s);
      };
      stage.addEventListener('wheel', wheel, { passive: false });
      // Dragging the ground chooses what is in the box drawn; with the space bar or the middle button it moves the board.
      let space = false;
      let stopPan = () => {};
      const key = (event: KeyboardEvent) => {
        if (event.code !== 'Space' || (event.target as Element).closest('textarea, input')) return;
        // On a button, or in what hangs on one, it presses that. Let go of anywhere, the board is held no more.
        const pressing = (event.target as Element).closest('button, .hang');
        if (pressing && event.type === 'keydown') return;
        if (!pressing) event.preventDefault();
        space = event.type === 'keydown';
        stage.toggleAttribute('data-pan', space);
      };
      const drag = (event: PointerEvent) => {
        if (!(event.button === 1 || (event.button === 0 && space))) return;
        event.preventDefault();
        event.stopPropagation();
        stage.setPointerCapture(event.pointerId);
        stopPan();
        stopPan = hear(stage, event.pointerId, (next) => at.translateBy(next.movementX, next.movementY), () => stopPan());
      };
      addEventListener('keydown', key);
      addEventListener('keyup', key);
      stage.addEventListener('pointerdown', drag, true);
      const mouse = (event: MouseEvent) => { if (event.button === 1 || space) event.stopPropagation(); };
      stage.addEventListener('mousedown', mouse, true);
      // Where a system pastes with the middle button, moving the board with it pastes nothing.
      const third = (event: MouseEvent) => {
        // One that the system takes away says no button.
        if (event.type === 'pointercancel') { if (middle.current === Infinity) middle.current = performance.now(); return; }
        if (event.button !== 1) return;
        event.preventDefault();
        middle.current = event.type === 'pointerdown' ? Infinity : performance.now();
      };
      // Let go anywhere.
      const thirds = [[stage, 'pointerdown'], [window, 'pointerup'], [window, 'pointercancel'], [stage, 'mouseup'], [stage, 'auxclick']] as const;
      for (const [on, name] of thirds) on.addEventListener(name, third as EventListener, true);
      return () => {
        for (const [on, name] of thirds) on.removeEventListener(name, third as EventListener, true);
        tools();
        fingers();
        rows!.stop();
        changed!.stop();
        carrier.current = null;
        carried.dispose();
        ghost.remove();
        stage.removeEventListener('pointermove', point);
        stage.removeEventListener('pointerleave', away);
        stage.removeEventListener('pointerdown', taken, true);
        stage.removeEventListener('wheel', wheel);
        stage.removeEventListener('pointerdown', drag, true);
        stopPan();
        stage.removeEventListener('mousedown', mouse, true);
        removeEventListener('keydown', key);
        removeEventListener('keyup', key);
        // And nothing after: taking the graph down lets go of what was held, which would say it anew.
        left = true;
        if (body) others?.board(body, null);
        hand.stop();
        // Closing loses nothing: the picture is taken all the same, and the text held and followed until it is in.
        void mine.close().then(() => { unwatch(); held.release(); });
        at.dispose();
        holder.remove();
        graph.current = null;
        setBoard(null);
        live.current = null;
        picture.current = null;
      };
    };
    // What goes wrong here is not caught by what catches it while the app is drawn.
    void held.ready.then(async () => {
      // Without it the lines go as X6 finds them.
      await loadWays(AVOID).catch((error: unknown) => console.warn(error));
      const [standing] = await Promise.all([body && !gone ? inText(held.doc, on.name, code) : null, letters(code)]);
      if (!gone) end = begin(held.doc, standing);
    }).catch(onWrong);
    return () => {
      gone = true;
      if (end) end(); else held.release();
    };
  }, [stage, body, epoch, code, on, sync, others, view, fit, look, put, write, step, onWrong]);

  const chosen = () => graph.current!.getSelectedCells();
  const remove = () => step((at) => at.removeCells(chosen()));
  /** Copies that were just put down: on top of the rest, apart from what they are copies of, and chosen. */
  const copies = (at: Graph, cells: Cell[], top: number) => {
    regroup(cells);
    raise(cells, top);
    at.resetSelection(cells);
  };
  const paste = (at: Graph) => {
    if (!takes(at, at.getCellsInClipboard().map((cell) => itemOf(cell).kind))) return;
    const top = live.current!.top();
    copies(at, at.paste({ offset: 24 }), top);
  };
  // Past the clipboard: what was copied before stays to be pasted.
  const again = () => step((at) => {
    const cells = copyable(chosen());
    if (!cells.length || !takes(at, cells.map((cell) => itemOf(cell).kind))) return;
    const top = live.current!.top();
    const made = Object.values(at.model.cloneSubGraph(cells.toSorted((a, b) => a.getZIndex()! - b.getZIndex()!), { deep: true }));
    for (const cell of made) cell.translate(24, 24);
    at.addCell(made);
    copies(at, made, top);
  });
  const tone = (next: Tone | 'none') => step(() => {
    for (const cell of chosen()) {
      const { tone: _, ...item } = itemOf(cell);
      redraw(cell, (next === 'none' ? item : { ...item, tone: next }) as Item);
    }
  });
  /** What was taken away by others while somebody wrote on it is put there again, with what they wrote. False where the board takes no more. */
  const putBack = (item: Item, box: Writing | null) => {
    const at = graph.current!;
    if (!fits(at, [item.kind])) return false;
    const ends = item.kind === 'line' ? [(item as Line).from, (item as Line).to] : [];
    if (ends.some((end) => typeof end === 'string' && !at.getCellById(end)) || !reads(item, brought.current)) {
      // What the line joined is gone, or what the board brought to draw it with: its words stand by themselves, as near as a board goes.
      const { x, y } = box ? at.graphToLocal(box.x + box.w / 2, box.y + box.h / 2) : at.graphToLocal(stage!.clientWidth / 2, stage!.clientHeight / 2);
      const [near, high] = [x, y].map((value) => Math.max(1000 - FAR, Math.min(FAR - 1000, value))) as [number, number];
      if (!put('text', near, high, { text: item.text })) return false;
    } else step(() => { if (item.kind === 'line') at.addEdge(edgeOf(item as Line, live.current!.top())); else at.addNode(nodeOf(item as Node, live.current!.top())); });
    say(t('It was removed meanwhile, so yours was put back'));
    return true;
  };
  /**
   * The words are put on their thing: what was changed of them since the field
   * was opened, on what stands there now, which others may have written on.
   */
  const written = (text: string) => {
    const at = graph.current;
    const from = open.current;
    if (!from) return;
    const { id, item, fresh } = from;
    live.current?.catchUp();
    const cell = at?.getCellById(id);
    const was = item.text ?? '';
    const next = text === was ? was : text.trimEnd();
    // Taken away, and nothing new was typed: it stays away.
    const back = !cell && next !== was && next.trim();
    // Where the board has no room for it any more, or is away, the field stays with what was typed, to be copied or left later. Escape gives it up.
    if (back && !(escaped.current && unplaced.current === id) && !(at && putBack({ ...item, text: next }, from))) {
      if (unplaced.current !== id) say(at ? t('Limit reached') : t('Failed, try again'), { bad: true });
      unplaced.current = id;
      return;
    }
    unplaced.current = null;
    open.current = null;
    setWriting(null);
    if (!at) return;
    // Words with no words are nothing.
    const bare = item.kind === 'text' || item.kind === 'heading';
    if (!cell) return;
    if (next === was && !(fresh && bare && !next.trim())) return;
    const { text: merged, both } = mergeKept(was, next, itemOf(cell).text ?? '');
    if (both) say(t('Others changed it meanwhile, so both are kept'));
    const change = () => { if (bare && !merged.trim()) at.removeCell(cell); else redraw(cell, { ...itemOf(cell), text: merged.trim() ? merged : undefined }); };
    // The first words of what was just put down are one step with putting it there.
    if (!fresh) return step(change);
    change();
    live.current!.flush();
    look();
  };
  putWords.current = written;
  /** What found no place would go with the board. The field may still be written in: a phone goes back without leaving it first. */
  const leave = async () => {
    if (open.current) written(typed.current);
    if (!unplaced.current || await sure(t('Leave without saving?'), t('Leave'))) onClose();
  };
  /** The dialog stays open until the code is on the board: what was typed is not lost where it cannot go there. */
  const coded = () => {
    const { item, code: next } = coding!;
    // While the board is away, as when its text is opened anew, nothing can go on it.
    if (next.trim() && next !== item?.code && !graph.current) return say(t('Failed, try again'), { bad: true });
    if (next.trim()) {
      if (!item) {
        if (!add('html', { code: next })) return;
      } else if (next !== item.code) {
        try { recode(item, (now) => mergeText(item.code!, next, now, { lines: true }) ?? next); } catch (error) { return say((error as Error).message, { bad: true }); }
      }
    }
    setCoding(null);
  };
  /** On the code that stands there now, which others may have changed, or taken away with its thing. */
  const recode = (item: Node, change: (code: string) => string) => {
    live.current?.catchUp();
    const cell = graph.current?.getCellById(item.id);
    const code = change(cell ? (itemOf(cell) as Node).code! : item.code!);
    if (code.length > LONGEST) throw new Error(t('File too large'));
    if (cell) step(() => redraw(cell, { ...itemOf(cell), code } as Item));
    // Also what runs in it saves by this, and keeps what it has where this says no.
    else if (!graph.current) { if (code !== item.code) throw Object.assign(new Error(t('Failed, try again')), { name: 'Said' }); }
    else if (code !== item.code && !putBack({ ...item, code }, null)) throw new Error(t('Limit reached'));
  };
  const goInside = (item: Node) => void pageOf(item.code!).then((name) => setInside({
    item,
    on: {
      name, width: item.w, height: item.h, fills: false, body: null,
      save: async (_base, change) => recode(item, change),
    },
  }), (error: Error) => say(error.message, { bad: true }));

  const reshape = (kind: string) => step(() => { for (const cell of chosen()) redraw(cell, { ...itemOf(cell), kind } as Item); });
  /** The words of what is chosen, made into others. */
  const reword = (into: (words: string) => string) => step(() => { for (const cell of chosen()) { const item = itemOf(cell); redraw(cell, { ...item, text: into(item.text ?? '') }); } });
  const restyle = (change: { dashed?: boolean; head?: boolean }) => step(() => {
    for (const cell of chosen()) {
      const { dashed, head, ...item } = itemOf(cell) as Line;
      redraw(cell, { ...item, ...(change.dashed ?? dashed ? { dashed: true } : {}), ...(change.head ?? head !== false ? {} : { head: false }) });
    }
  });
  /** Changes how what is chosen looks. One after another of the same kind, as a colour is dragged about, is one step. */
  const restyled = (change: Change, run: string) => step(() => {
    for (const cell of chosen()) {
      const next = Object.fromEntries(Object.entries({ ...itemOf(cell), ...change }).filter(([, value]) => value !== undefined));
      redraw(cell, next as unknown as Item);
    }
  }, `look ${run} ${chosen().map((cell) => cell.id).join(' ')}`);
  /** What several things are to be instead, all of them in one step as long as one drag lasts. */
  const together = (items: Item[], run: string) => step((at) => { for (const item of items) { const cell = at.getCellById(item.id); if (cell) redraw(cell, item); } }, run);
  /** What several things take up together. */
  const spread = (): Area | null => {
    const nodes = chosen().filter((cell) => cell.isNode());
    const box = nodes.length > 1 ? graph.current!.getCellsBBox(nodes) : null;
    return box && { x: box.x, y: box.y, w: Math.max(1, box.width), h: Math.max(1, box.height) };
  };
  const bend = (strokes: Stroke[], run: string) => step((at) => {
    const cell = bends.current && at.getCellById(bends.current.id);
    if (!cell) return;
    const next = bent(itemOf(cell) as Node, strokes);
    if (next) redraw(cell, next); else at.removeCell(cell);
  }, run);
  const unpoint = ([stroke, index]: Held) => {
    const cell = graph.current!.getCellById(bends.current!.id);
    if (!cell) return;
    setBending({ id: cell.id, held: null });
    bend(pointGone(strokesOf(itemOf(cell) as Node), stroke, index), '');
  };
  /** Done with its points: the whole of it is held again. */
  const straight = () => {
    bends.current = null;
    setBending(null);
    const [one, another] = chosen();
    if (one?.isNode() && !another) graph.current!.createTransformWidget(one);
  };
  const grouped = () => step(() => {
    const cells = chosen();
    const own = new Set(cells.map((cell) => cell.getData<Node>().group));
    // All of one group already: it is taken apart.
    const next = own.size === 1 && !own.has(undefined) ? undefined : newId();
    opened.current = null;
    for (const cell of cells) { const { group: _, ...item } = itemOf(cell); redraw(cell, { ...item, ...(next ? { group: next } : {}) } as Item); }
  });
  const align = (how: Align) => step(() => {
    const nodes = chosen().filter((cell): cell is CellNode => cell.isNode());
    const to = aligned(nodes.map((node) => { const { x, y, width, height } = node.getBBox(); return { x, y, w: width, h: height }; }), how);
    for (const [index, node] of nodes.entries()) node.setPosition(to[index]!.x, to[index]!.y);
  });
  /** Back, or forward again. Words that are being written are put on their thing first, and are the first to go back. */
  const travel = (forward: boolean) => {
    if (open.current) written(typed.current);
    if (forward) live.current?.redo(); else live.current?.undo();
  };

  /** Takes what is chosen, to be put down again. */
  const copy = () => {
    const cells = copyable(chosen());
    if (!cells.length) return;
    graph.current!.copy(cells, { deep: true });
    copied.current = { mark: '', words: cells.map((cell) => itemOf(cell).text).filter(Boolean).join('\n') };
  };
  /** The browser's own copy and cut, by key or from its menu. By key it is taken already (onKey), and what was cut is gone. */
  const onCopy = (event: React.ClipboardEvent) => {
    if (!graph.current || (event.target as Element).closest('textarea, input')) return;
    if (chosen().length) { copy(); if (event.type === 'cut') remove(); } else if (copied.current?.mark !== '') return;
    if (!copied.current) return;
    event.preventDefault();
    copied.current.mark = newId();
    event.clipboardData.setData('text/plain', copied.current.words);
    event.clipboardData.setData(COPIED, copied.current.mark);
  };
  /** A picture, words from elsewhere, or what was copied here. */
  const onPaste = (event: React.ClipboardEvent) => {
    const at = graph.current;
    if (!at || (event.target as Element).closest('textarea, input')) return;
    event.preventDefault();
    if (performance.now() - middle.current < MIDDLE_MS) return;
    const data = event.clipboardData;
    // Word and Pages also put a picture of the text on the clipboard.
    // Read by the browser's own parser, which runs and fetches nothing of it.
    const written = new DOMParser().parseFromString(data.getData('text/html'), 'text/html').body.textContent.trim();
    const pictures = [...data.files].filter(isPicture);
    // What comes from elsewhere lies where the pointer is, or where there is room.
    if (pictures.length && !written) return void addPictures(pictures, pointer.current ?? undefined);
    const whole = data.getData('text/plain').replace(/\r\n?/gu, '\n').slice(0, WORDS).toWellFormed();
    const words = whole.trim();
    // The mark is the same too where the browser was told of neither, as one that says nothing of a copy outside a field.
    if (!words || data.getData(COPIED) === copied.current?.mark) return step(() => { if (!at.isClipboardEmpty()) paste(at); });
    // A picture in SVG, as other places for drawing put it on the clipboard: taken apart into what it is made of.
    if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/iu.test(whole.trimStart())) return addSvg(data.getData('text/plain'), pointer.current ?? undefined);
    const table = tableFrom(whole);
    const [kind, rest]: [string, Partial<Node>] = table
      ? ['table', { text: table.text, w: Math.min(960, Math.max(SIZES.table[0], table.columns * 120)), h: table.rows * 32 + 16 }]
      : ['text', { text: words, ...(words.length > 40 ? { w: 360 } : {}) }];
    let spot = pointer.current;
    if (!spot) {
      const [wide, high] = sizeOf(kind);
      const { w = wide, h = high } = rest;
      const drawn = nodeOf({ id: '', kind, x: 0, y: 0, ...rest, w, h }, 0);
      const free = room(at, kind, drawn.width!, drawn.height!);
      spot = { x: free.x + w / 2, y: free.y + h / 2 };
    } else spot = beside(at, spot);
    const cell = put(kind, spot.x, spot.y, rest);
    if (cell && !pointer.current) reveal(at, [cell]);
  };
  const onDrop = (event: React.DragEvent) => {
    const at = graph.current;
    const files = [...event.dataTransfer.files];
    if (!at || !files.length) return;
    // Else the browser opens the file in place of the app.
    event.preventDefault();
    void addPictures(files.filter(isPicture), at.clientToLocal(event.clientX, event.clientY));
    const other = files.find((file) => !isPicture(file));
    if (other) say(whyNot(other, t('This file')), { bad: true });
  };

  const onKey = (event: React.KeyboardEvent) => {
    const at = graph.current;
    // What hangs on a button of the bar has keys of its own.
    if ((event.target as Element).closest('textarea, input, .hang')) return;
    const key = event.key.toLowerCase();
    // Enter presses the button it is on.
    if (key === 'enter' && (event.target as Element).closest('button')) return;
    const command = event.metaKey || event.ctrlKey;
    // A tool can be taken up before the board has come.
    const taken = !command && !event.altKey ? TOOL_KEYS[key] : undefined;
    if (taken) { setTool(taken); event.preventDefault(); event.stopPropagation(); return; }
    if (!at) return;
    const nudge: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    if (command && key === 's') void picture.current?.take();
    else if (command && key === 'z') travel(event.shiftKey);
    else if (command && key === 'y') travel(true);
    else if (command && key === 'a') at.resetSelection(at.getCells());
    // The browser goes on with these three, and says so: onCopy, onPaste.
    else if (command && (key === 'c' || key === 'x' || key === 'v')) {
      if (key !== 'v') copy();
      if (key === 'x') remove();
      return event.stopPropagation();
    }
    else if (command && key === 'd') again();
    else if (command && key === 'g') { if (chosen().length > 1) grouped(); }
    else if ((key === 'delete' || key === 'backspace') && bending?.held) unpoint(bending.held);
    else if (key === 'delete' || key === 'backspace') remove();
    // One press of an arrow after another is one step.
    else if (nudge[key] && chosen().length) step(() => { for (const cell of chosen()) if (cell.isNode()) cell.translate(nudge[key]![0] * (event.shiftKey ? 10 : 1), nudge[key]![1] * (event.shiftKey ? 10 : 1)); }, `nudge ${chosen().map((cell) => cell.id).join(' ')}`);
    else if (key === 'escape' && adding) setAdding(null);
    else if (key === 'escape' && inHand.current !== 'select') setTool('select');
    else if ((key === 'escape' || key === 'enter') && bending) straight();
    else if (key === 'escape' && chosen().length) at.cleanSelection();
    else if (key === 'enter' && chosen().length === 1) write(chosen()[0]!);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const near = (by: number) => {
    const at = graph.current;
    // Not there while the board is still coming.
    if (!at) return;
    const [px, py] = [stage!.clientWidth / 2, stage!.clientHeight / 2];
    const local = at.graphToLocal(px, py);
    const s = Math.min(CLOSEST, Math.max(FARTHEST, at.zoom() * by));
    at.zoomTo(s);
    at.translate(px - local.x * s, py - local.y * s);
  };
  return (
    <Dialog label={t('Board')} className="dialog-hand" onClose={() => void leave()}>
      <div
        className="hand"
        onKeyDown={onKey}
        onCopy={onCopy}
        onCut={onCopy}
        onPaste={onPaste}
        onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={onDrop}
      >
        <style>{BOARD_CSS}</style>
        <div className="hand-stage inkboard ink-canvas" data-tool={tool === 'select' ? undefined : tool} ref={setStage} tabIndex={-1} onPointerDown={(event) => { if (!(event.target as Element).closest('textarea')) event.currentTarget.focus({ preventScroll: true }); }} />

        {/* The keys stay the canvas's while these are pressed. */}
        <div onPointerDownCapture={() => stage?.focus({ preventScroll: true })} onMouseDown={stay}>
          {picked && picked.things > 1 && !writing && graph.current && <Hold graph={graph.current} view={view} ids={picked.ids} items={() => chosen().map(itemOf)} onChange={together} onDone={() => live.current?.step()} />}
          {bending && graph.current && (
            <Anchors
              graph={graph.current} view={view} held={bending.held} onHeld={(held) => setBending({ ...bending, held })} onChange={bend} onDone={() => live.current?.step()}
              item={() => { const cell = graph.current?.getCellById(bending.id); return cell ? itemOf(cell) as Node : null; }}
            />
          )}
        </div>

        {body && board && <Seen graph={graph} body={body} board={board} view={view} marks={marks} />}

        <input ref={chooser} type="file" accept={PICTURES} multiple hidden onChange={(event) => { const files = [...event.target.files ?? []].filter(isPicture); event.target.value = ''; stage!.focus({ preventScroll: true }); void addPictures(files); }} />

        <div className="hand-bar hand-close"><BarTool icon="close" label={t('Close')} onClick={() => void leave()} /></div>
        <div className="hand-bar hand-add" onMouseDown={stay}>
          <BarTool icon="plus" label={t('Add')} disabled={!board} aria-expanded={Boolean(adding)} onClick={(event) => setAdding(adding ? null : event.currentTarget)} />
          <hr />
          {TOOLS.map((one) => <BarTool key={one} icon={TOOL_ICONS[one]} label={toolNames()[one]} pressed={tool === one} disabled={!board} onClick={() => setTool(one)} />)}
          <hr />
          <BarTool icon="undo" label={t('Undo')} disabled={!can.undo} onClick={() => travel(false)} />
          <BarTool icon="redo" label={t('Redo')} disabled={!can.redo} onClick={() => travel(true)} />
        </div>
        {picked && stage && !writing && (
          <Pick
            picked={picked} stage={stage} parts={parts}
            onTone={tone} onShape={reshape} onPlot={(type) => reword((words) => retyped(words, type))} onBoxes={(on) => reword((words) => withBoxes(words, on))} onLine={restyle} onAlign={align}
            onCode={() => { const item = itemOf(graph.current!.getCellById(picked.html!)) as Node; setCoding({ item, code: item.code! }); }}
            onInside={() => goInside(itemOf(graph.current!.getCellById(picked.html!)) as Node)}
            onGroup={grouped}
            onAgain={again} onFront={() => step(() => raise(chosen(), live.current!.top()))} onRemove={remove}
          />
        )}
        {picked && stage && !writing && picked.items.length > 0 && <Inspect key={picked.ids.join(' ')} items={picked.items} area={spread()} onArea={(to, run) => { const from = spread(); if (from) together(scaled(chosen().map(itemOf), from, to), `area ${run} ${picked.ids.join(' ')}`); }} drawn={graph.current?.findViewByCell(picked.ids[0]!)?.container ?? null} stage={stage} onChange={restyled} />}
        {writing && (
          // The key: writing in another one starts over.
          <WritingField key={writing.id} writing={writing} drawn={graph.current?.findViewByCell(writing.id)?.container ?? null} onWords={(words) => { typed.current = words; }} onDone={written} onEnd={(escape) => { escaped.current = escape; stage!.focus({ preventScroll: true }); escaped.current = false; }} />
        )}
        {/* Kept or taken back here too: the line at the foot of the page lies under the canvas. */}
        {post?.unread?.bodies.includes(body!) && <DecideHere post={post} />}
        <div className="hand-bar hand-zoom">
          <BarTool icon="minus" label={t('Smaller')} onClick={() => near(0.8)} />
          <Button aria-label={t('Fit the window')} {...tip(t('Fit the window'))} onClick={fit}>{Math.round(zoom * 100)}%</Button>
          <BarTool icon="plus" label={t('Larger')} onClick={() => near(1.25)} />
        </div>
      </div>
      {adding && <Shelf anchor={adding} parts={parts} group={group} onGroup={setGroup} onClose={() => setAdding(null)} onPick={(kind) => { setAdding(null); if (kind === 'html') setCoding({ item: null, code: '' }); else if (kind === 'image') chooser.current!.click(); else if (kind === 'path') setTool('pencil'); else add(kind); }} onDrag={carry} />}
      {coding && (
        <Dialog label={t('Code')} onClose={() => setCoding(null)}>
          <div className="wish">
            <textarea className="area ed-make-code" rows={12} aria-label={t('Code')} maxLength={LONGEST} spellCheck={false} autoCapitalize="off" value={coding.code} onChange={(event) => setCoding({ ...coding, code: event.target.value })} />
            <div>
              <Button onClick={() => setCoding(null)}>{t('Cancel')}</Button>
              <Button kind="main" disabled={!coding.code.trim()} onClick={coded}>{coding.item ? t('Update') : t('Insert')}</Button>
            </div>
          </div>
          <Notes />
        </Dialog>
      )}
      {inside && <Screen on={inside.on} code={inside.item.code!} onClose={() => setInside(null)} />}
      {/* What is said lies under a dialog that is open: here it is over the board. */}
      {!coding && <Notes />}
    </Dialog>
  );
}
