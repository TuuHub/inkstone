// A board, on a canvas that takes the whole window. Things are put down, moved,
// sized, written in and joined by lines here; what draws them is what a reader
// sees them with. AntV X6 does the holding of things. Several can have it open
// at once: what the board is lies in the shared document of its text (live.ts),
// and what readers get of it is taken as it goes (picture.ts).

import { Clipboard, Graph, Selection, Snapline, Transform, type Cell, type Edge, type Node as CellNode } from '@antv/x6';
import * as React from 'react';
import * as Y from 'yjs';

import { t } from '#core/shared/words.ts';
import { mergeKept, mergeText } from '#merge/words.ts';
import { joinLive, liveName, readLive, readyLive, tookLive } from '#widgets/board-live.ts';
import { BOARD_CSS, edgeOf, itemOf, nodeOf, partHtml, redraw, shapes } from '#widgets/board-draw.ts';
import { boardCode, boardFrom, boardIds, GROUPS, LONGEST, SIZES, sizeOf, TONES, WORDS, type Group, type Item, type Line, type Node, type Part, type Tone } from '#widgets/board.ts';
import { SANDBOX } from '#widgets/host.ts';
import { Screen, type OnHand } from '../Hand.tsx';
import { useWorld } from '../library.tsx';
import { isPicture, keepPicture as sendPicture, PICTURES, whyNot, whyNotSent } from '../sync/files.ts';
import { isDark } from '../theme.ts';
import { Button, Dialog, Hang, Notes, say, Segments } from '../ui/ui.tsx';
import { makeWidget } from '../widgets.ts';
import { keepLive, raise, type Live } from './live.ts';
import { inText, keepPicture, type Picture, type Place } from './picture.ts';
import { Seen, signal } from './Seen.tsx';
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

/** Where nothing is shared, the board is this browser's alone, and its picture goes into the text the way any change by hand does. */
function byHand(on: OnHand, code: string, map: Y.Map<unknown>): Place {
  let last = code;
  return {
    now: () => on.name,
    holds: () => Promise.resolve(last),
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

const names = (): Record<Part, string> => ({
  card: t('Card'), button: t('Button'), tag: t('Tag'), list: t('List'), segments: t('Segments'), switch: t('Switch'), field: t('Field'),
  callout: t('Callout'), stat: t('Stat'), person: t('Person'), text: t('Text'), heading: t('Heading'), frame: t('Frame'),
  rect: t('Rectangle'), rounded: t('Rounded rectangle'), terminal: t('Start or end'), ellipse: t('Ellipse'), diamond: t('Diamond'),
  parallelogram: t('Parallelogram'), hexagon: t('Hexagon'), cylinder: t('Database'), document: t('Document'), actor: t('Actor'), note: t('Sticky note'),
  checklist: t('Checklist'), table: t('Table'), code: t('Code'), formula: t('Formula'), quote: t('Quote'), qr: t('QR code'), image: t('Picture'),
  bars: t('Bar chart'), trend: t('Line chart'), pie: t('Pie chart'), progress: t('Progress'),
  steps: t('Steps'), timeline: t('Timeline'), kanban: t('Column'), quadrant: t('Quadrant'), funnel: t('Funnel'),
});
const groupNames = (): [Group, string][] => [['shapes', t('Shapes')], ['content', t('Content')], ['charts', t('Charts')], ['flows', t('Flows')], ['interface', t('Interface')]];
/** What one of these is put down with: the shape of what it reads, to be written over. */
const SAMPLES: Partial<Record<Part, string>> = {
  list: '\n1\n2', segments: 'A\nB\nC', checklist: '[x] 1\n[ ] 2\n[ ] 3', table: 'A | B\n1 | 2\n3 | 4', code: 'js\nconst a = 1;', formula: 'E = mc^2',
  qr: 'https://example.com', bars: 'A: 3\nB: 5\nC: 4', trend: 'A: 2\nB: 5\nC: 4\nD: 7', pie: 'A: 5\nB: 3\nC: 2', steps: '1\n2\n3',
  timeline: '1 | A\n2 | B\n3 | C', quadrant: 'A\nB\nC\nD', funnel: 'A: 100\nB: 60\nC: 30',
};
/** What one is called. One that the board brings goes by its own name, which may be any word. */
const nameFor = (kind: string): string => (Object.hasOwn(names(), kind) ? names()[kind as Part] : kind);
/** The words one is put down with, to be written over. Lines of text stand empty until written. */
function wordsFor(kind: string): string | undefined {
  const name = nameFor(kind);
  if (kind === 'text' || kind === 'heading' || kind === 'image') return undefined;
  if (kind === 'list') return `${name}${SAMPLES.list}`;
  if (kind === 'kanban') return `${name}\n1\n2`;
  if (kind === 'stat') return `0\n${name}`;
  if (kind === 'progress') return `${name}: 60`;
  return Object.hasOwn(SAMPLES, kind) ? SAMPLES[kind as Part] : name;
}
const tones = (): Record<Tone | 'none', string> => ({ none: t('White'), gray: t('Gray'), blue: t('Blue'), green: t('Green'), yellow: t('Yellow'), orange: t('Orange'), red: t('Red') });

/** The code of an html thing as it is typed: of a new one, or of one that is there, as it was then. */
interface Coding { item: Node | null; code: string }
/** What is chosen, and where it is on the stage. */
interface Picked { ids: string[]; x: number; top: number; bottom: number; html: Node | null; copies: boolean }

/** Where words are written in a thing: over it, or for a line in the middle of it. */
function boxOf(at: Graph, cell: Cell): Box {
  const box = at.localToGraph(cell.isNode() ? cell.getBBox() : at.getCellsBBox([cell])!);
  const s = at.zoom();
  const [w, h] = cell.isNode() ? [box.width, box.height] : [160 * s, 28 * s];
  return { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, w, h, s };
}

/** What of the chosen can be copied: a line that is joined to what is not chosen would bring that with it. */
const copyable = (chosen: Cell[]) => chosen.filter((cell) => !cell.isEdge() || [cell.getSourceCell(), cell.getTargetCell()].every((end) => !end || chosen.includes(end)));

/** `onWrong`: it cannot be drawn. */
export default function Canvas({ on, code, onClose, onWrong }: { on: OnHand; code: string; onClose: () => void; onWrong: (error: Error) => void }) {
  const { sync, others } = useWorld();
  const { body } = on;
  /** Which board, once that is known: all who open it go by the same. */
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
  const [coding, setCoding] = React.useState<Coding | null>(null);
  const [inside, setInside] = React.useState<{ item: Node; on: OnHand } | null>(null);
  /** The button the components hang on, while they are shown. */
  const [adding, setAdding] = React.useState<HTMLElement | null>(null);
  const [group, setGroup] = React.useState<Group>('shapes');
  /** The components this board brings of its own. */
  const [parts, setParts] = React.useState(() => boardFrom(code).parts);
  const brought = React.useRef(parts);
  brought.current = parts;
  const chooser = React.useRef<HTMLInputElement>(null);
  /** The words that are being written, until they are put on their thing, and what stands in the field. */
  const open = React.useRef<Writing | null>(null);
  open.current = writing;
  const typed = React.useRef('');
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
    const box = at.localToGraph(at.getCellsBBox(cells)!);
    const [first] = cells;
    const item = cells.length === 1 && first!.isNode() ? first!.getData<Node>() : null;
    setPicked({ ids: cells.map((cell) => cell.id), x: box.x + box.width / 2, top: box.y, bottom: box.y + box.height, html: item?.kind === 'html' ? itemOf(first!) as Node : null, copies: copyable(cells).length > 0 });
  }, []);

  const write = React.useCallback((cell: Cell, fresh = false) => {
    const item = itemOf(cell);
    if (item.kind === 'html') return setCoding({ item: item as Node, code: (item as Node).code! });
    typed.current = item.text ?? '';
    setWriting({ id: cell.id, item, fresh, ...boxOf(graph.current!, cell) });
  }, []);

  /** One step, to be taken back at once. */
  const step = React.useCallback((work: (at: Graph) => void) => {
    const at = graph.current;
    if (!at) return;
    live.current!.step();
    at.startBatch('hand');
    work(at);
    at.stopBatch('hand');
    live.current!.flush();
    look();
  }, [look]);

  /** A new thing with its middle at this point of the board. */
  const put = React.useCallback((kind: string, x: number, y: number, rest: Partial<Node> = {}) => {
    const [wide, high] = sizeOf(kind, brought.current);
    const { w = wide, h = high } = rest;
    const item: Node = { id: newId(), kind, x: Math.round((x - w / 2) / 10) * 10, y: Math.round((y - h / 2) / 10) * 10, ...rest, w, h };
    let cell: CellNode;
    step((at) => { cell = at.addNode(nodeOf(item, live.current!.top())); });
    graph.current!.resetSelection(cell!);
    return cell!;
  }, [step]);

  /** This point of the board, or the middle of what is seen: a little off it where something was put there a moment ago. */
  const room = (at: Graph, point?: { x: number; y: number }) => {
    const { x, y } = point ?? at.graphToLocal(stage!.clientWidth / 2, stage!.clientHeight / 2);
    const spot = { x, y };
    const taken = () => at.getNodes().some((node) => Math.abs(node.getPosition().x + node.getSize().width / 2 - spot.x) < 12 && Math.abs(node.getPosition().y + node.getSize().height / 2 - spot.y) < 12);
    while (taken()) { spot.x += 24; spot.y += 24; }
    return spot;
  };

  const add = (kind: string, rest: Partial<Node> = {}) => {
    const at = graph.current;
    if (!at) return;
    const { x, y } = room(at);
    const words = kind === 'html' ? undefined : wordsFor(kind);
    const cell = put(kind, x, y, { ...(words ? { text: words } : {}), ...rest });
    if (kind !== 'html') write(cell, !words);
  };

  /** Pictures from this device: sent as a text's are, then put down side by side, at `point` or in the middle. */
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
    if (graph.current !== at || !sent.length) return;
    const middle = point ?? at.graphToLocal(stage!.clientWidth / 2, stage!.clientHeight / 2);
    const wide = sent.reduce((all, { w }) => all + w + 20, -20);
    let { x, y } = room(at, { x: middle.x - (wide - sent[0]!.w) / 2, y: middle.y });
    x -= sent[0]!.w / 2;
    at.resetSelection(sent.map((picture) => {
      const cell = put('image', x + picture.w / 2, y, picture);
      x += picture.w + 20;
      return cell;
    }));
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
      const at: Graph = new Graph({
        container: holder, async: false, autoResize: stage,
        grid: { visible: true, size: 10, type: 'dot', args: { color: 'var(--line)', thickness: 1 } },
        scaling: { min: FARTHEST, max: CLOSEST },
        // A press on the point of a box is no line yet: it is one once the pointer leaves the point.
        magnetThreshold: 'onleave',
        connecting: {
          snap: { radius: 24 }, allowBlank: true, allowLoop: false, allowNode: true, allowPort: true, highlight: true,
          // Without ends of its own: given ones would win over the things it is pulled between.
          createEdge() {
            const { source: _from, target: _to, ...edge } = edgeOf({ id: newId(), kind: 'line', from: [0, 0], to: [0, 0] }, live.current!.top());
            return at.createEdge(edge);
          },
        },
      });
      graph.current = at;
      at.use(new Snapline({ enabled: true }));
      at.use(new Selection({ enabled: true, multiple: true, rubberband: true, movable: true, showNodeSelectionBox: true, showEdgeSelectionBox: false, pointerEvents: 'none' }));
      at.use(new Transform({ resizing: { enabled: true, minWidth: 24, minHeight: 24, orthogonal: true }, rotating: false }));
      at.use(new Clipboard({ enabled: true }));

      const mine = keepPicture(map, id, place);
      picture.current = mine;
      // Whoever drew here last may have left before the picture was taken.
      if (place.now() === on.name) mine.check();
      /** The box that words are written in goes where its thing went. */
      const along = () => setWriting((now) => { const cell = now && at.getCellById(now.id); return cell ? { ...now, ...boxOf(at, cell) } : now; });
      const hand = keepLive(at, map, stage, {
        done: mine.changed,
        followed: () => { mine.heard(); look(); along(); view.tick(); },
        parted: (next) => { shapes({ parts: next, fill }); setParts(next); },
        can: (undo, redo) => setCan({ undo, redo }),
        failed: onWrong,
      });
      live.current = hand;
      const unwatch = place.watch((said) => {
        try { join(said); mine.came(said); } catch (error) { onWrong(error as Error); }
      });
      fit();
      setZoom(at.zoom());
      // Keys, and what is pasted, go to the canvas from the start and not only once it was pressed.
      if (document.activeElement === stage.closest('dialog')) stage.focus({ preventScroll: true });

      // Where this one is, for the others on the board.
      let pointer: [number, number] | undefined;
      let left = false;
      const tell = () => { if (body && !left) others?.board(body, { id, ...(pointer ? { at: pointer } : {}), picked: at.getSelectedCells().slice(0, HELD).map((cell) => cell.id) }); };
      const point = (event: PointerEvent) => {
        const local = at.clientToLocal(event.clientX, event.clientY);
        pointer = [Math.round(local.x), Math.round(local.y)];
        tell();
      };
      const away = () => { pointer = undefined; tell(); };
      stage.addEventListener('pointermove', point);
      stage.addEventListener('pointerleave', away);
      tell();

      const moved = () => { setZoom(at.zoom()); along(); look(); view.tick(); };
      at.on('scale', moved);
      at.on('translate', moved);
      at.on('cell:changed', view.tick);
      at.on('selection:changed', ({ added, removed }) => {
        // The ends of a line that is held can be taken elsewhere.
        for (const cell of removed) if (cell.isEdge() && at.getCellById(cell.id)) cell.removeTools();
        for (const cell of added) if (cell.isEdge()) cell.addTools([{ name: 'source-arrowhead' }, { name: 'target-arrowhead' }]);
        look();
        tell();
      });
      at.on('node:change:position', look);
      at.on('node:resized', ({ node }) => redraw(node, itemOf(node)));
      // A line goes by right angles only while both of its ends are at things.
      at.on('edge:connected', ({ edge }: { edge: Edge }) => redraw(edge, itemOf(edge)));
      // What lies in a frame goes along with it.
      let carried: CellNode[] = [];
      at.on('node:mousedown', ({ node }) => {
        const room = node.getBBox();
        carried = node.getData<Node>().kind === 'frame' ? at.getNodes().filter((other) => other !== node && room.containsRect(other.getBBox()) && !at.isSelected(other)) : [];
      });
      let was: { x: number; y: number } | null = null;
      at.on('node:move', ({ node }) => { was = node.getPosition(); });
      at.on('node:moving', ({ node }) => {
        const now = node.getPosition();
        if (was) for (const other of carried) other.translate(now.x - was.x, now.y - was.y);
        was = now;
      });
      at.on('cell:dblclick', ({ cell }) => write(cell));
      at.on('blank:dblclick', ({ x, y }) => write(put('text', x, y), true));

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
      const key = (event: KeyboardEvent) => {
        if (event.code !== 'Space' || (event.target as Element).closest('textarea, input')) return;
        event.preventDefault();
        space = event.type === 'keydown';
        stage.toggleAttribute('data-pan', space);
      };
      const drag = (event: PointerEvent) => {
        if (!(event.button === 1 || (event.button === 0 && space))) return;
        event.preventDefault();
        event.stopPropagation();
        stage.setPointerCapture(event.pointerId);
        const move = (next: PointerEvent) => at.translateBy(next.movementX, next.movementY);
        const stop = () => { stage.removeEventListener('pointermove', move); stage.removeEventListener('pointerup', stop); };
        stage.addEventListener('pointermove', move);
        stage.addEventListener('pointerup', stop);
      };
      addEventListener('keydown', key);
      addEventListener('keyup', key);
      stage.addEventListener('pointerdown', drag, true);
      const mouse = (event: MouseEvent) => { if (event.button === 1 || space) event.stopPropagation(); };
      stage.addEventListener('mousedown', mouse, true);
      return () => {
        stage.removeEventListener('pointermove', point);
        stage.removeEventListener('pointerleave', away);
        stage.removeEventListener('pointerdown', taken, true);
        stage.removeEventListener('wheel', wheel);
        stage.removeEventListener('pointerdown', drag, true);
        stage.removeEventListener('mousedown', mouse, true);
        removeEventListener('keydown', key);
        removeEventListener('keyup', key);
        // And nothing after: taking the graph down lets go of what was held, which would say it anew.
        left = true;
        if (body) others?.board(body, null);
        unwatch();
        hand.stop();
        // Closing loses nothing: the picture is taken all the same, and the text held until it is in.
        void mine.close().then(held.release);
        at.dispose();
        holder.remove();
        graph.current = null;
        live.current = null;
        picture.current = null;
      };
    };
    // What goes wrong here is not caught by what catches it while the app is drawn.
    void held.ready.then(async () => {
      const standing = body && !gone ? await inText(held.doc, on.name, code) : null;
      if (!gone) end = begin(held.doc, standing);
    }).catch(onWrong);
    return () => {
      gone = true;
      if (end) end(); else held.release();
    };
  }, [stage, body, epoch, code, on, sync, others, view, fit, look, put, write, onWrong]);

  const chosen = () => graph.current!.getSelectedCells();
  const remove = () => step((at) => at.removeCells(chosen()));
  const paste = (at: Graph) => {
    const top = live.current!.top();
    const cells = at.paste({ offset: 24 });
    raise(cells, top);
    at.resetSelection(cells);
  };
  const again = () => step((at) => {
    const cells = copyable(chosen());
    if (!cells.length) return;
    at.copy(cells.toSorted((a, b) => a.getZIndex()! - b.getZIndex()!), { deep: true });
    paste(at);
  });
  const tone = (next: Tone | 'none') => step(() => {
    for (const cell of chosen()) {
      const { tone: _, ...item } = itemOf(cell);
      redraw(cell, (next === 'none' ? item : { ...item, tone: next }) as Item);
    }
  });
  /** What was taken away by others while somebody wrote on it is put there again, with what they wrote. */
  const putBack = (item: Item, box: Writing | null) => {
    const at = graph.current!;
    const ends = item.kind === 'line' ? [(item as Line).from, (item as Line).to] : [];
    if (ends.some((end) => typeof end === 'string' && !at.getCellById(end))) {
      // What the line joined is gone: its words stand by themselves.
      const { x, y } = box ? at.graphToLocal(box.x + box.w / 2, box.y + box.h / 2) : at.graphToLocal(stage!.clientWidth / 2, stage!.clientHeight / 2);
      put('text', x, y, { text: item.text });
    } else step(() => { if (item.kind === 'line') at.addEdge(edgeOf(item as Line, live.current!.top())); else at.addNode(nodeOf(item as Node, live.current!.top())); });
    say(t('It was removed meanwhile, so yours was put back'));
  };
  /**
   * The words are put on their thing: what was changed of them since the field
   * was opened, on what stands there now, which others may have written on.
   */
  const written = (text: string) => {
    const at = graph.current;
    const from = open.current;
    if (!from) return;
    open.current = null;
    setWriting(null);
    if (!at) return;
    const { id, item, fresh } = from;
    live.current!.catchUp();
    const cell = at.getCellById(id);
    const was = item.text ?? '';
    const next = text === was ? was : text.trimEnd();
    // Words with no words are nothing.
    const bare = item.kind === 'text' || item.kind === 'heading';
    if (!cell) {
      // Nothing new was typed: it stays away.
      if (next !== was && next.trim()) putBack({ ...item, text: next }, from);
      return;
    }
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
  const coded = () => {
    const { item, code: next } = coding!;
    setCoding(null);
    if (!next.trim()) return;
    if (!item) return add('html', { code: next });
    if (next !== item.code) recode(item, (now) => mergeText(item.code!, next, now, { lines: true }) ?? next);
  };
  /** On the code that stands there now, which others may have changed, or taken away with its thing. */
  const recode = (item: Node, change: (code: string) => string) => {
    live.current?.catchUp();
    const cell = graph.current?.getCellById(item.id);
    const code = change(cell ? (itemOf(cell) as Node).code! : item.code!);
    if (code.length > LONGEST) throw new Error(t('File too large'));
    if (cell) step(() => redraw(cell, { ...itemOf(cell), code } as Item));
    else if (graph.current && code !== item.code) putBack({ ...item, code }, null);
  };
  const goInside = (item: Node) => void pageOf(item.code!).then((name) => setInside({
    item,
    on: {
      name, width: item.w, height: item.h, fills: false, body: null,
      save: async (_base, change) => recode(item, change),
    },
  }), (error: Error) => say(error.message, { bad: true }));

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
    const data = event.clipboardData;
    // Word and Pages also put a picture of the text on the clipboard.
    // Read by the browser's own parser, which runs and fetches nothing of it.
    const written = new DOMParser().parseFromString(data.getData('text/html'), 'text/html').body.textContent.trim();
    const pictures = [...data.files].filter(isPicture);
    if (pictures.length && !written) return void addPictures(pictures);
    const words = data.getData('text/plain').replace(/\r\n?/gu, '\n').trim().slice(0, WORDS).toWellFormed();
    // The mark is the same too where the browser was told of neither, as one that says nothing of a copy outside a field.
    if (!words || data.getData(COPIED) === copied.current?.mark) return step(() => { if (!at.isClipboardEmpty()) paste(at); });
    const { x, y } = room(at);
    put('text', x, y, { text: words, ...(words.length > 40 ? { w: 360 } : {}) });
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

  // A bar over the canvas does not take the keys from it: its buttons come and go, and the keys would go with them.
  const stay = (event: React.MouseEvent) => event.preventDefault();

  const onKey = (event: React.KeyboardEvent) => {
    const at = graph.current;
    if (!at || (event.target as Element).closest('textarea, input')) return;
    const key = event.key.toLowerCase();
    const command = event.metaKey || event.ctrlKey;
    const nudge: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    if (command && key === 's') void picture.current?.take();
    else if (command && key === 'z') { if (event.shiftKey) live.current?.redo(); else live.current?.undo(); }
    else if (command && key === 'y') live.current?.redo();
    else if (command && key === 'a') at.resetSelection(at.getCells());
    // The browser goes on with these three, and says so: onCopy, onPaste.
    else if (command && (key === 'c' || key === 'x' || key === 'v')) {
      if (key !== 'v') copy();
      if (key === 'x') remove();
      return event.stopPropagation();
    }
    else if (command && key === 'd') again();
    else if (key === 'delete' || key === 'backspace') remove();
    else if (nudge[key] && chosen().length) step(() => { for (const cell of chosen()) if (cell.isNode()) cell.translate(nudge[key]![0] * (event.shiftKey ? 10 : 1), nudge[key]![1] * (event.shiftKey ? 10 : 1)); });
    else if (key === 'escape' && adding) setAdding(null);
    else if (key === 'escape' && chosen().length) at.cleanSelection();
    else if (key === 'enter' && chosen().length === 1) write(chosen()[0]!);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const near = (by: number) => {
    const at = graph.current!;
    const [px, py] = [stage!.clientWidth / 2, stage!.clientHeight / 2];
    const local = at.graphToLocal(px, py);
    const s = Math.min(CLOSEST, Math.max(FARTHEST, at.zoom() * by));
    at.zoomTo(s);
    at.translate(px - local.x * s, py - local.y * s);
  };
  // Over what is chosen, and under it where there is no room above.
  const bar = picked && stage && !writing ? {
    left: Math.min(stage.clientWidth - 180, Math.max(180, picked.x)),
    top: picked.top > EDGE.top + 56 ? picked.top - 56 : Math.min(stage.clientHeight - 112, picked.bottom + 16),
  } : null;
  return (
    <Dialog label={t('Board')} className="dialog-hand" onClose={onClose}>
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
        <div className="hand-stage inkboard ink-canvas" ref={setStage} tabIndex={-1} onPointerDown={(event) => { if (!(event.target as Element).closest('textarea')) event.currentTarget.focus({ preventScroll: true }); }} />

        {body && board && <Seen graph={graph} body={body} board={board} view={view} />}

        <input ref={chooser} type="file" accept={PICTURES} multiple hidden onChange={(event) => { const files = [...event.target.files ?? []].filter(isPicture); event.target.value = ''; stage!.focus({ preventScroll: true }); void addPictures(files); }} />

        <div className="hand-bar hand-close"><Button icon="close" label={t('Close')} onClick={onClose} /></div>
        <div className="hand-bar hand-add" onMouseDown={stay}>
          <Button icon="plus" label={t('Add')} aria-expanded={Boolean(adding)} onClick={(event) => setAdding(adding ? null : event.currentTarget)} />
          <hr />
          <Button icon="undo" label={t('Undo')} disabled={!can.undo} onClick={() => live.current?.undo()} />
          <Button icon="redo" label={t('Redo')} disabled={!can.redo} onClick={() => live.current?.redo()} />
        </div>
        {bar && (
          <div className="hand-bar hand-pick" style={bar} role="toolbar" aria-label={t('Board')} onMouseDown={stay}>
            {(['none', ...TONES] as const).map((one) => <button key={one} type="button" className={`swatch ink-swatch tone-${one}`} aria-label={tones()[one]} data-tip={tones()[one]} onClick={() => tone(one)} />)}
            {picked!.html && <Button icon="code" label={t('Code')} onClick={() => setCoding({ item: picked!.html!, code: picked!.html!.code! })} />}
            {picked!.html && <Button icon="brush" label={t('Change on screen')} onClick={() => goInside(picked!.html!)} />}
            {picked!.copies && <Button icon="copy" label={t('Duplicate')} onClick={again} />}
            <Button icon="up" label={t('Bring to front')} onClick={() => step(() => raise(chosen(), live.current!.top()))} />
            <Button icon="trash" label={t('Delete')} onClick={remove} />
          </div>
        )}
        {writing && (
          // The key: writing in another one starts over.
          <WritingField key={writing.id} writing={writing} drawn={graph.current?.findViewByCell(writing.id)?.container ?? null} onWords={(words) => { typed.current = words; }} onDone={written} onEnd={() => stage!.focus({ preventScroll: true })} />
        )}
        <div className="hand-bar hand-zoom">
          <Button aria-label={t('Smaller')} onClick={() => near(0.8)}>−</Button>
          <Button aria-label={t('Fit the window')} data-tip={t('Fit the window')} onClick={fit}>{Math.round(zoom * 100)}%</Button>
          <Button aria-label={t('Larger')} onClick={() => near(1.25)}>+</Button>
        </div>
      </div>
      {adding && (
        // Each as it will be, which says what it is better than a name would.
        <Hang anchor={adding} placement="right-start" label={t('Add')} className="ink-shelf" onClose={() => setAdding(null)}>
          <Segments label={t('Add')} value={group} options={groupNames()} onChange={setGroup} />
          <div className="inkboard">
            {[...GROUPS[group], ...(group === 'content' ? [...Object.keys(parts ?? {}), 'html'] : [])].map((kind) => {
              const name = kind === 'html' ? 'HTML' : nameFor(kind);
              const [w, h] = sizeOf(kind, parts);
              return (
                <div key={kind} className="ink-shelf-one">
                  {kind === 'html'
                    ? <span className="ink-shelf-code">{'</>'} HTML</span>
                    // A large one is drawn smaller to begin with, so that its words can still be read.
                    : <div inert style={{ width: Math.min(w, 200), height: Math.min(h, 136), zoom: Math.min(1, 150 / Math.min(w, 200), 104 / Math.min(h, 136)) }} dangerouslySetInnerHTML={{ __html: partHtml({ kind, text: wordsFor(kind) ?? name }, parts) }} />}
                  <button type="button" aria-label={name} data-tip={name} onClick={() => { setAdding(null); if (kind === 'html') setCoding({ item: null, code: '' }); else if (kind === 'image') chooser.current!.click(); else add(kind); }} />
                </div>
              );
            })}
          </div>
        </Hang>
      )}
      {coding && (
        <Dialog label={t('Code')} onClose={() => setCoding(null)}>
          <div className="wish">
            <textarea className="area ed-make-code" rows={12} aria-label={t('Code')} maxLength={LONGEST} spellCheck={false} autoCapitalize="off" value={coding.code} onChange={(event) => setCoding({ ...coding, code: event.target.value })} />
            <div>
              <Button onClick={() => setCoding(null)}>{t('Cancel')}</Button>
              <Button kind="main" disabled={!coding.code.trim()} onClick={coded}>{coding.item ? t('Update') : t('Insert')}</Button>
            </div>
          </div>
        </Dialog>
      )}
      {inside && <Screen on={inside.on} code={inside.item.code!} onClose={() => setInside(null)} />}
      {/* What is said lies under a dialog that is open: here it is over the board. */}
      <Notes />
    </Dialog>
  );
}
